"""Train and save the selected classifiers on the development dataset."""

from __future__ import annotations

from pathlib import Path

import joblib
import pandas as pd

from src.data.load_data import load_csv
from src.features.schema import CLASSIFICATION_TARGETS, INPUT_FEATURES
from src.models.baseline.classification import create_classification_pipeline
from src.models.decision.decision_policy import SELECTED_MODELS
from src.models.decision.model_inference import model_path
from src.models.advanced.xgboost_classification import (
    create_xgboost_pipeline,
    encode_xgboost_target,
)


PROJECT_ROOT = Path(__file__).resolve().parents[3]
DATA_DIRECTORY = PROJECT_ROOT / "data" / "raw"
MODEL_DIRECTORY = PROJECT_ROOT / "models"


def get_dataset_path() -> Path:
    csv_files = list(DATA_DIRECTORY.glob("*.csv"))

    if not csv_files:
        raise FileNotFoundError(
            f"No CSV dataset found in {DATA_DIRECTORY}"
        )

    if len(csv_files) > 1:
        raise ValueError(
            f"Expected exactly one CSV dataset in {DATA_DIRECTORY}, "
            f"found {len(csv_files)}"
        )

    return csv_files[0]


def train_and_save_model(
    dataframe: pd.DataFrame,
    target: str,
    directory: Path = MODEL_DIRECTORY,
) -> Path:
    """Fit the same estimator family and preprocessing used in policy evaluation."""

    X = dataframe[INPUT_FEATURES]
    y = dataframe[target]
    name, _ = SELECTED_MODELS[target]
    if name == "xgboost":
        y = encode_xgboost_target(y)
        pipeline = create_xgboost_pipeline(y)
    else:
        pipeline = create_classification_pipeline(name)

    pipeline.fit(X, y)

    path = model_path(target, directory)
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, path)
    return path


def main() -> None:
    dataset_path = get_dataset_path()

    print(
        f"Loading dataset: {dataset_path.name}"
    )

    dataframe = load_csv(dataset_path)

    print(
        f"Dataset loaded successfully: "
        f"{len(dataframe)} rows"
    )

    print(
        "\nTraining selected classifiers..."
    )

    for target in CLASSIFICATION_TARGETS:
        print(
            f"\nTraining target: {target}"
        )

        model_path = train_and_save_model(
            dataframe=dataframe,
            target=target,
        )

        print(
            f"Saved model: {model_path}"
        )

    print(
        "\nFinal model training complete."
    )


if __name__ == "__main__":
    main()
