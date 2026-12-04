"""Record the bundled photographs' CNN results for the frontend-only demo.

From the project root: python -m frontend.scripts.build_inspection_example [--check]
"""

import argparse
from hashlib import sha256
import json
from pathlib import Path

from backend.app.services.image_prediction_service import predict_casting_image
from src.models.image.predict_casting_image import COMPACT_MODEL_PATH


FRONTEND = Path(__file__).resolve().parents[1]
EXAMPLES = FRONTEND / "public" / "inspection"
REPORT = FRONTEND.parent / "reports/image_model/surface_cnn_evaluation.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare with the existing record.")
    args = parser.parse_args()
    if not COMPACT_MODEL_PATH.is_file():
        raise SystemExit("Prepare the compact image CNN before recording example inspections.")
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    evaluation = {
        key: report[key]
        for key in ("checkpoint_sha256", "classes", "split_counts", "confusion_matrix")
    }
    outputs = {FRONTEND / "src/data/surface-evaluation.json": evaluation}
    for filename in ("casting-sample.jpeg", "casting-reference.jpeg"):
        example = EXAMPLES / filename
        image = example.read_bytes()
        result = predict_casting_image(image, "image/jpeg")
        if result["model"]["sha256"] != evaluation["checkpoint_sha256"]:
            raise SystemExit("The evaluation report and loaded model have different checkpoint hashes.")
        outputs[example.with_suffix(".result.json")] = {
            "image_sha256": sha256(image).hexdigest(),
            "model_sha256": result["model"]["sha256"],
            "result": result,
        }
    for output, record in outputs.items():
        if args.check:
            if json.loads(output.read_text(encoding="utf-8")) != record:
                raise SystemExit(f"{output.name} differs from the current inspection evidence.")
            print(f"Verified {output.name}.")
        else:
            output.write_text(json.dumps(record, indent=2, allow_nan=False) + "\n", encoding="utf-8")
            print(f"Wrote {output.name}.")


if __name__ == "__main__":
    main()
