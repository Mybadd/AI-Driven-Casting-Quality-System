"""Engineering review service combining SHAP and metallurgical interpretation."""

from __future__ import annotations

from pathlib import Path
from typing import Dict

import pandas as pd
from xgboost import DMatrix

from src.analysis.metallurgical_rules import build_quality_review
from src.analysis.shap_to_engineer import generate_engineering_review
from src.features.schema import INPUT_FEATURES
from src.models.decision.decision_policy import MODEL_LABELS, SELECTED_MODELS
from src.models.decision.model_inference import load_model


PROJECT_ROOT = Path(__file__).resolve().parents[2]

SHAP_DIRECTORY = (
    PROJECT_ROOT
    / "reports"
    / "evaluation"
    / "shap"
)


TARGET_TO_SHAP_FILE = {
    "Defect": SHAP_DIRECTORY / "defect" / "global_feature_importance.csv",
    "Porosity": SHAP_DIRECTORY / "porosity" / "global_feature_importance.csv",
    "Scrap": SHAP_DIRECTORY / "scrap" / "global_feature_importance.csv",
}


def explain_batch(target: str, casting_input: dict) -> dict:
    """Decompose the fitted model's score into additive log-odds for this row."""
    pipeline = load_model(target)
    preprocessor = pipeline.named_steps["preprocessor"]
    estimator = pipeline.named_steps["model"]
    row = preprocessor.transform(pd.DataFrame([casting_input], columns=INPUT_FEATURES))
    if SELECTED_MODELS[target][0] == "xgboost":
        contributions = estimator.get_booster().predict(DMatrix(row), pred_contribs=True)[0]
        terms, base = contributions[:-1], contributions[-1]
    else:
        terms = row[0] * estimator.coef_[0]
        base = estimator.intercept_[0]

    grouped = dict.fromkeys(INPUT_FEATURES, 0.0)
    for name, value in zip(preprocessor.get_feature_names_out(), terms, strict=True):
        feature = "Alloy" if name.startswith("categorical__") else name.removeprefix("numerical__")
        grouped[feature] += float(value)
    ranked = sorted(grouped.items(), key=lambda item: abs(item[1]), reverse=True)
    review = build_quality_review(target, [(name, abs(value)) for name, value in ranked])
    for factor, (_, value) in zip(review["factors"], ranked, strict=True):
        factor["contribution"] = value
    review.update(
        scope="batch", unit="log_odds", model=MODEL_LABELS[SELECTED_MODELS[target][0]], base_log_odds=float(base),
        statement="Signed contributions show how this batch's inputs add to its model score in log-odds.",
    )
    return review


def get_engineering_review(
    target: str,
    top_n: int = 4,
) -> Dict:
    """Return SHAP-informed engineering factors for a target."""

    if target not in TARGET_TO_SHAP_FILE:
        raise ValueError(
            f"Unsupported target: {target}. "
            f"Supported targets: {list(TARGET_TO_SHAP_FILE)}"
        )

    shap_path = TARGET_TO_SHAP_FILE[target]

    if not shap_path.exists():
        raise FileNotFoundError(
            f"SHAP importance file not found: {shap_path}"
        )

    return generate_engineering_review(
        target=target,
        shap_csv_path=shap_path,
        top_n=top_n,
    )


def get_all_engineering_reviews(top_n: int = 4) -> Dict[str, Dict]:
    """Return engineering reviews for all supported quality targets."""

    return {
        target: get_engineering_review(target, top_n=top_n)
        for target in TARGET_TO_SHAP_FILE
    }
