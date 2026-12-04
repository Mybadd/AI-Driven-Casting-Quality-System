from io import BytesIO
from hashlib import sha256
import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api import image_routes
from backend.app.services import image_prediction_service as service
from src.models.image.predict_casting_image import COMPACT_MODEL_PATH


app = FastAPI()
app.include_router(image_routes.router)
client = TestClient(app)
EXAMPLES = Path(__file__).resolve().parents[2] / "frontend/public/inspection"


def encode(image, fmt="PNG", **options):
    with BytesIO() as stream:
        image.save(stream, fmt, **options)
        return stream.getvalue()


def upload(data, mime="image/png"):
    return client.post("/api/image/predict", files={"file": ("sample", data, mime)})


@pytest.mark.parametrize(
    ("payload", "mime", "code"),
    [
        (b"", "image/png", 400),
        (b"not an image", "image/jpeg", 400),
        (encode(Image.new("RGB", (2, 2)), "GIF"), "image/png", 415),
        (encode(Image.new("RGB", (2, 2))), "image/webp", 415),
        (encode(Image.new("RGB", (2, 2))), "application/octet-stream", 415),
        (encode(Image.new("RGBA", (2, 2), (0, 0, 0, 0))), "image/png", 400),
        (
            encode(Image.new("RGB", (2, 2)), save_all=True, append_images=[Image.new("RGB", (2, 2), "white")]),
            "image/png",
            400,
        ),
    ],
    ids=["empty", "corrupt", "gif", "mismatched-type", "unknown-type", "transparent", "animated"],
)
def test_invalid_photo_rejected_before_inference(monkeypatch, payload, mime, code):
    monkeypatch.setattr(service, "get_image_predictor", lambda: pytest.fail("Unexpected model load"))
    assert upload(payload, mime).status_code == code


def test_photo_limits_apply_to_file_bytes_and_decoded_pixels(monkeypatch):
    png = encode(Image.new("RGB", (5, 4)))
    monkeypatch.setattr(service, "MAX_IMAGE_PIXELS", 19)
    assert upload(png).status_code == 413
    monkeypatch.setattr(image_routes, "MAX_IMAGE_SIZE", len(png) - 1)
    response = upload(png)
    assert response.status_code == 413 and "MiB" in response.json()["detail"]


def test_prediction_receives_oriented_rgb_on_white(monkeypatch):
    class Recorder:
        def predict(self, image):
            assert image.mode == "RGB"
            return {"size": list(image.size), "first_pixel": list(image.getpixel((0, 0)))}

    monkeypatch.setattr(service, "get_image_predictor", Recorder)
    photo = Image.new("RGBA", (2, 3), (0, 0, 0, 128))
    orientation = Image.Exif()
    orientation[274] = 6
    response = upload(encode(photo, exif=orientation))
    assert response.status_code == 200
    assert response.json()["result"] == {"size": [3, 2], "first_pixel": [127, 127, 127]}


def test_unloadable_checkpoint_does_not_report_ready_or_blame_upload(monkeypatch):
    def broken_checkpoint():
        raise ValueError("malformed checkpoint")

    monkeypatch.setattr(service, "get_image_predictor", broken_checkpoint)
    assert not service.vision_ready()
    assert upload(encode(Image.new("RGB", (2, 2)))).status_code == 503


@pytest.mark.parametrize("stem", ["casting-sample", "casting-reference"])
def test_recorded_results_belong_to_the_bundled_photographs(stem):
    data = (EXAMPLES / f"{stem}.jpeg").read_bytes()
    record = json.loads((EXAMPLES / f"{stem}.result.json").read_text(encoding="utf-8"))
    evaluation = json.loads((EXAMPLES.parents[1] / "src/data/surface-evaluation.json").read_text(encoding="utf-8"))
    assert record["image_sha256"] == sha256(data).hexdigest()
    assert record["model_sha256"] == record["result"]["model"]["sha256"] == evaluation["checkpoint_sha256"]
    assert evaluation["classes"] == record["result"]["model"]["classes"]
    scores = record["result"]["class_probabilities"]
    assert set(scores) == {"def_front", "ok_front"} and sum(scores.values()) == pytest.approx(1, abs=0.0002)
    assert record["result"]["predicted_class"] == max(scores, key=scores.get)


@pytest.mark.skipif(not COMPACT_MODEL_PATH.is_file(), reason="Live compact weights have not been prepared")
def test_live_sample_upload_includes_scores_and_aligned_class_evidence():
    data = (EXAMPLES / "casting-sample.jpeg").read_bytes()
    response = upload(data, "image/jpeg")
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["model"]["input_size"] == 128
    grid = result["activation_map"]
    assert grid["target"] == result["predicted_class"]
    assert len(grid["values"]) == grid["width"] * grid["height"] == 64
    assert all(0 <= value <= 1 for value in grid["values"])
