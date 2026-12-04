
"""Reusable inference utilities for trained casting-quality models."""

from __future__ import annotations

from pathlib import Path
from typing import Dict

import pandas as pd

from src.features.schema import INPUT_FEATURES
from src.models.artifact import load_artifact
from src.models.decision.decision_policy import SELECTED_MODELS


PROJECT_ROOT = Path(__file__).resolve().parents[3]
MODEL_DIRECTORY = PROJECT_ROOT / "models"

def model_path(target: str, directory: Path = MODEL_DIRECTORY) -> Path:
    if target not in SELECTED_MODELS:
        raise ValueError(
            f"Unsupported target: {target}. "
            f"Supported targets: {list(SELECTED_MODELS)}"
        )
    model_name, _ = SELECTED_MODELS[target]
    return directory / target.lower() / f"{model_name}_pipeline.joblib"


def load_model(target: str):
    """Read the classifier selected by the evaluation policy."""
    return load_artifact(model_path(target)).model


def validate_input(casting_input: Dict) -> None:
    """Validate that all approved model inputs are present."""

    missing = [
        feature
        for feature in INPUT_FEATURES
        if feature not in casting_input
    ]

    if missing:
        raise ValueError(
            f"Missing required input features: {missing}"
        )


def predict_probability(
    target: str,
    casting_input: Dict,
) -> float:
    """Return the predicted Yes probability for one casting input."""

    validate_input(casting_input)

    model = load_model(target)

    input_dataframe = pd.DataFrame(
        [casting_input],
        columns=INPUT_FEATURES,
    )

    probability = model.predict_proba(
        input_dataframe
    )[0, 1]

    return float(probability)


def predict_all_targets(
    casting_input: Dict,
) -> Dict[str, float]:
    """Return predicted Yes probabilities for all classification targets."""

    validate_input(casting_input)

    return {
        target: predict_probability(
            target=target,
            casting_input=casting_input,
        )
        for target in SELECTED_MODELS
    }
