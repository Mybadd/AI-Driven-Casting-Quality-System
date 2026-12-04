"""Prepare CastingIQ's local data and models from the development workbook.

    python -m src.prepare_showcase "../RAT_Readings(for VIT Project).xlsx"

Run before starting the API. The workbook is opened read-only. New artifacts
are staged and smoke-tested before installation. The generated CSV is stored
in data/raw/ and the four trained pipelines in models/.
"""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import joblib
import numpy as np
import pandas as pd

from src.analysis.scenario_constraints import NUMERIC_BOUNDS
from src.data.load_data import load_csv
from src.features.schema import ALL_TARGETS, CLASSIFICATION_TARGETS, INPUT_FEATURES
from src.models.advanced.train_final_xgboost import train_and_save_model
from src.models.anomaly.anomaly_inference import MODEL_PATH
from src.models.anomaly.isolation_forest import save_anomaly_model, train_anomaly_model
from src.models.decision.model_inference import PROJECT_ROOT, model_path


def read_workbook(path: Path) -> pd.DataFrame:
    frame = pd.read_excel(path, usecols=["Batch", *INPUT_FEATURES, *ALL_TARGETS])
    if frame.empty or frame.isna().any().any() or not frame["Batch"].is_unique:
        raise ValueError("Development readings must contain complete rows with unique batch IDs.")
    if not frame["Alloy"].isin(["Al-Si", "Al-Si-Mg", "Al-Si-Cu", "Al-Mg"]).all():
        raise ValueError("The workbook contains an unsupported alloy.")
    for name, (lo, hi) in NUMERIC_BOUNDS.items():
        if not pd.to_numeric(frame[name], errors="coerce").between(lo, hi).all():
            raise ValueError(f"{name} contains a value outside [{lo}, {hi}].")
    for target in CLASSIFICATION_TARGETS:
        if set(frame[target]) != {"Yes", "No"}:
            raise ValueError(f"{target} must contain both Yes and No labels.")
    if not pd.to_numeric(frame["Yield"], errors="coerce").between(0, 1).all():
        raise ValueError("Expected numeric Excel percentage cells for Yield (0 to 1).")
    frame["Yield"] = (frame["Yield"] * 100).round(8)
    return frame


def prepare(workbook: Path) -> None:
    frame = read_workbook(workbook)
    csv_path = PROJECT_ROOT / "data/raw/foundry_quality_dataset_13548.csv"
    if csv_path.exists():
        try:
            pd.testing.assert_frame_equal(load_csv(csv_path)[frame.columns], frame, check_dtype=False)
        except (AssertionError, KeyError) as exc:
            raise ValueError(f"Existing development CSV differs from the workbook: {csv_path}") from exc
    with TemporaryDirectory(dir=PROJECT_ROOT) as temp:
        stage = Path(temp)
        outputs = {}
        for target in CLASSIFICATION_TARGETS:
            path = train_and_save_model(frame, target, stage)
            probabilities = joblib.load(path).predict_proba(frame.loc[:1, INPUT_FEATURES])
            if not np.isfinite(probabilities).all() or not np.allclose(probabilities.sum(axis=1), 1):
                raise ValueError(f"Invalid probability output from {target}.")
            outputs[path] = model_path(target)
        anomaly_path = stage / MODEL_PATH.name
        detector = train_anomaly_model(frame[INPUT_FEATURES])
        save_anomaly_model(detector, anomaly_path)
        outputs[anomaly_path] = MODEL_PATH
        if not csv_path.exists():
            staged_csv = stage / csv_path.name
            frame.to_csv(staged_csv, index=False)
            outputs[staged_csv] = csv_path
        for source, destination in outputs.items():
            destination.parent.mkdir(parents=True, exist_ok=True)
            source.replace(destination)
            print(f"Prepared {destination.relative_to(PROJECT_ROOT)}")
    print(f"Ready for local analysis of {len(frame):,} development batches.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", nargs="?", type=Path,
                        default=PROJECT_ROOT.parent / "RAT_Readings(for VIT Project).xlsx")
    prepare(parser.parse_args().workbook)
