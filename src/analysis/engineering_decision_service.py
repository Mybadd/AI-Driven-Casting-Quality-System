"""Unified engineering decision service for casting quality analysis."""

from __future__ import annotations

from typing import Dict, List, Optional

from src.analysis.engineering_review_service import explain_batch
from src.analysis.prediction_service import analyze_casting_input
from src.analysis.scenario_explorer import explore_scenarios
from src.models.anomaly.anomaly_inference import MODEL_PATH as ANOMALY_PATH
from src.models.artifact import load_artifact
from src.models.decision.decision_policy import MODEL_LABELS, REVIEW_MARGIN, SELECTED_MODELS
from src.models.decision.model_inference import model_path


QUALITY_TARGETS = ("Defect", "Porosity", "Scrap")


def build_engineering_decision(
    casting_input: Dict,
    scenario_grids: Optional[Dict[str, Dict[str, List]]] = None,
) -> Dict:
    """
    Combine ML decisions, anomaly detection, engineering review,
    and optional constrained scenario exploration.

    The result is intended for engineer-facing analysis and dashboard use.
    It does not claim that ML explanations are proven causal relationships.
    Scenario exploration is model-based decision support, not guaranteed
    process optimization.
    """

    analysis = analyze_casting_input(casting_input)

    engineering_reviews = {}

    for target in QUALITY_TARGETS:
        engineering_reviews[target] = explain_batch(target, casting_input)

    scenario_exploration = {}

    if scenario_grids:
        for target, parameter_grid in scenario_grids.items():
            if target not in QUALITY_TARGETS:
                raise ValueError(
                    f"Unsupported scenario target: {target}. "
                    f"Supported targets: {QUALITY_TARGETS}"
                )

            scenario_exploration[target] = explore_scenarios(
                target=target,
                base_input=casting_input,
                parameter_grid=parameter_grid,
                top_n=5,
            )

    return {
        "input": casting_input,
        "quality_predictions": analysis["predictions"],
        "anomaly": analysis["anomaly"],
        "model_provenance": {
            "review_margin": REVIEW_MARGIN,
            "models": {
                target: {
                    "model": MODEL_LABELS[family],
                    "sha256": load_artifact(model_path(target)).sha256,
                    "threshold": threshold,
                }
                for target, (family, threshold) in SELECTED_MODELS.items()
            },
            "anomaly": {"model": "Isolation Forest", "sha256": load_artifact(ANOMALY_PATH).sha256},
        },
        "engineering_reviews": engineering_reviews,
        "scenario_exploration": scenario_exploration,
        "decision_note": (
            "Predictions and anomaly results are model-based signals. "
            "Engineering interpretation should be treated as review support, "
            "not as proof of causal relationships. "
            "Scenario exploration ranks feasible model-based scenarios "
            "within prototype bounds and does not represent guaranteed "
            "optimal process settings."
        ),
    }
