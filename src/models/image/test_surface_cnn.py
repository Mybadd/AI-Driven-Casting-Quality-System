import hashlib

import numpy as np
from PIL import Image
import pytest

from src.models.image import predict_casting_image
from src.models.image.surface_cnn import ARCHITECTURE, BLOCKS, CLASSES, IMAGE_SIZE, SurfaceCNN, input_pixels


@pytest.fixture
def identity_weights():
    # One centre tap per block carries brightness through pooling to the class head.
    arrays = {"architecture": ARCHITECTURE, "classes": CLASSES}
    channels = 1
    for i, (out, kernel, _, _) in enumerate(BLOCKS):
        weights = np.zeros((out, channels, kernel, kernel), dtype=np.float32)
        weights[0, 0, kernel // 2, kernel // 2] = 1
        arrays[f"kernel_{i}"] = weights
        arrays[f"bias_{i}"] = np.zeros(out, np.float32)
        channels = out
    head = np.zeros((2, channels), np.float32)
    head[:, 0] = [2, -2]
    return {**arrays, "head": head, "head_bias": np.zeros(2, np.float32)}


def test_served_logits_and_class_map_match_the_visible_half(tmp_path, monkeypatch, identity_weights):
    checkpoint = tmp_path / "casting.npz"
    np.savez(checkpoint, **identity_weights)
    monkeypatch.setattr(predict_casting_image, "COMPACT_MODEL_PATH", checkpoint)
    photo = Image.new("L", (128, 128))
    photo.paste(255, (0, 0, 64, 128))
    photo.save(tmp_path / "input.png")

    prediction = predict_casting_image.CastingImagePredictor().predict(tmp_path / "input.png")
    assert prediction["predicted_class"] == "def_front"
    assert prediction["model"]["input_size"] == IMAGE_SIZE
    assert prediction["model"]["sha256"] == hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    assert prediction["class_probabilities"] == {"def_front": 0.8808, "ok_front": 0.1192}
    activation = prediction["activation_map"]
    assert (activation["width"], activation["height"], activation["target"]) == (8, 8, "def_front")
    assert activation["values"] == ([1.] * 4 + [0.] * 4) * 8


def test_zero_support_stays_finite_and_transparent_rgb_does_not_leak(tmp_path, identity_weights):
    checkpoint = tmp_path / "casting.npz"
    np.savez(checkpoint, **identity_weights)
    probabilities, activation = SurfaceCNN(checkpoint).predict(Image.new("L", (8, 16), 0))
    np.testing.assert_equal(probabilities, [0.5, 0.5])
    assert activation["values"] == [0.] * 64
    transparent = Image.new("RGBA", (8, 16), (20, 180, 20, 0))
    with pytest.raises(ValueError, match="no visible pixels"):
        input_pixels(transparent)
    transparent.putpixel((0, 0), (255, 255, 255, 255))
    np.testing.assert_array_equal(input_pixels(transparent), input_pixels(Image.new("L", (8, 16), 255)))


def test_exif_orientation_applies_before_resize():
    view = Image.new("L", (16, 8))
    view.paste(255, (0, 0, 8, 8))
    upright = view.transpose(Image.Transpose.ROTATE_270)
    view.getexif()[274] = 6
    np.testing.assert_array_equal(input_pixels(view), input_pixels(upright))


def test_reversed_checkpoint_labels_are_rejected(tmp_path, identity_weights):
    checkpoint = tmp_path / "casting.npz"
    np.savez(checkpoint, **{**identity_weights, "classes": tuple(reversed(CLASSES))})
    with pytest.raises(ValueError, match="Unrecognized"):
        SurfaceCNN(checkpoint)
