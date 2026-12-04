"""Decision policy for casting-quality classification outputs."""

from __future__ import annotations

from typing import Dict


SELECTED_MODELS = {
    "Defect": ("xgboost", 0.48),
    "Porosity": ("xgboost", 0.47),
    "Scrap": ("balanced_logistic_regression", 0.50),
}
DECISION_THRESHOLDS = {target: spec[1] for target, spec in SELECTED_MODELS.items()}
MODEL_LABELS = {"xgboost": "XGBoost", "balanced_logistic_regression": "Balanced logistic regression"}

REVIEW_MARGIN = 0.10


def review_bounds(threshold: float) -> tuple[float, float]:
    return threshold - REVIEW_MARGIN, threshold + REVIEW_MARGIN


def classify_prediction(
    target: str,
    probability: float,
) -> Dict[str, object]:
    """Classify a predicted probability using the selected operating threshold."""

    if target not in DECISION_THRESHOLDS:
        raise ValueError(
            f"Unsupported target: {target}. "
            f"Supported targets: {list(DECISION_THRESHOLDS)}"
        )

    threshold = DECISION_THRESHOLDS[target]

    lower, upper = review_bounds(threshold)
    if probability >= upper:
        state = "High-risk"
        decision = "Further engineering investigation recommended."
    elif probability <= lower:
        state = "Low-risk"
        decision = "No high-risk signal from the classification model."
    else:
        state = "Review"
        decision = (
            "Prediction is close to the decision boundary; "
            "engineering review recommended."
        )

    return {
        "target": target,
        "probability": round(float(probability), 4),
        "threshold": threshold,
        "state": state,
        "decision": decision,
    }


def classify_all_predictions(
    probabilities: Dict[str, float],
) -> Dict[str, Dict[str, object]]:
    """Apply the decision policy to all target probabilities."""

    return {
        target: classify_prediction(
            target=target,
            probability=probability,
        )
        for target, probability in probabilities.items()
    }
