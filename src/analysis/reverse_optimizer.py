"""Historical-data-guided reverse optimization for casting defect risk."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from src.data.load_data import load_csv
from src.features.schema import INPUT_FEATURES, NUMERICAL_FEATURES
from src.analysis.scenario_constraints import validate_scenario_constraints
from src.models.decision.model_inference import (
    load_model,
    predict_probability,
)


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATASET_PATH = (
    PROJECT_ROOT
    / "data"
    / "raw"
    / "foundry_quality_dataset_13548.csv"
)


def load_optimization_data() -> pd.DataFrame:
    """Load historical process records used for candidate generation."""

    dataframe = load_csv(DATASET_PATH)

    missing = [
        feature
        for feature in INPUT_FEATURES
        if feature not in dataframe.columns
    ]

    if missing:
        raise ValueError(
            f"Dataset is missing required features: {missing}"
        )

    return dataframe[INPUT_FEATURES + ["Defect"]].copy()


def calculate_parameter_distance(
    candidates: pd.DataFrame,
    original_input: dict,
    reference_data: pd.DataFrame,
) -> np.ndarray:
    """Calculate standardized distance from the original settings."""

    standard_deviations = (
        reference_data[NUMERICAL_FEATURES]
        .std()
        .replace(0, 1)
    )

    candidate_values = (
        candidates[NUMERICAL_FEATURES].to_numpy(dtype=float)
    )

    original_values = np.array(
        [original_input[feature] for feature in NUMERICAL_FEATURES],
        dtype=float,
    )

    scales = standard_deviations.to_numpy(dtype=float)

    distances = np.sqrt(
        np.mean(
            ((candidate_values - original_values) / scales) ** 2,
            axis=1,
        )
    )

    return distances


def build_recommendations(
    evaluated: pd.DataFrame,
    baseline_probability: float,
) -> list[dict]:
    """Select minimum-change, lowest-risk and balanced candidates."""

    improved = evaluated[
        evaluated["predicted_probability"] < baseline_probability
    ].copy()

    if improved.empty:
        return []

    improved["risk_rank"] = improved[
        "predicted_probability"
    ].rank(pct=True)

    improved["distance_rank"] = improved[
        "parameter_distance"
    ].rank(pct=True)

    improved["balanced_score"] = (
        improved["risk_rank"] + improved["distance_rank"]
    ) / 2

    strategies = [
        (
            "minimum_change",
            "Smallest parameter adjustment",
            "parameter_distance",
        ),
        (
            "best_defect_reduction",
            "Lowest predicted defect probability",
            "predicted_probability",
        ),
        (
            "balanced",
            "Balance of defect reduction and parameter adjustment",
            "balanced_score",
        ),
    ]

    recommendations = []
    selected_settings = set()

    for strategy, description, sort_column in strategies:
        ranked = improved.sort_values(
            sort_column,
            ascending=True,
        )

        selected = None

        for _, candidate in ranked.iterrows():
            settings_key = tuple(
                candidate[feature]
                for feature in INPUT_FEATURES
            )

            if settings_key not in selected_settings:
                selected = candidate
                selected_settings.add(settings_key)
                break

        if selected is None:
            continue

        candidate_parameters = {
            feature: (
                selected[feature].item()
                if isinstance(selected[feature], np.generic)
                else selected[feature]
            )
            for feature in INPUT_FEATURES
        }

        recommendations.append(
            {
                "strategy": strategy,
                "description": description,
                "parameters": candidate_parameters,
                "defect_probability": float(
                    selected["predicted_probability"]
                ),
                "risk_reduction": float(
                    baseline_probability
                    - selected["predicted_probability"]
                ),
                "parameter_distance": float(
                    selected["parameter_distance"]
                ),
                "parameter_changes": {
                    feature: {
                        "original": float(
                            selected[f"{feature}_original"]
                        )
                        if feature != "Alloy"
                        else selected[f"{feature}_original"],
                        "recommended": candidate_parameters[feature],
                    }
                    for feature in INPUT_FEATURES
                    if selected[feature] != selected[f"{feature}_original"]
                },
            }
        )

    return recommendations


def optimize_defect_parameters(
    casting_input: dict,
) -> dict:
    """Find historical process settings with lower predicted defect risk."""

    missing = [
        feature
        for feature in INPUT_FEATURES
        if feature not in casting_input
    ]

    if missing:
        raise ValueError(
            f"Missing required input features: {missing}"
        )

    validate_scenario_constraints(casting_input)

    baseline_probability = predict_probability(
        target="Defect",
        casting_input=casting_input,
    )

    historical_data = load_optimization_data()

    alloy_data = historical_data[
        historical_data["Alloy"] == casting_input["Alloy"]
    ].copy()
	
    alloy_data = alloy_data[
    alloy_data["Defect"].astype(str).str.strip().str.casefold() == "no"].copy()
    if alloy_data.empty:
    	raise ValueError(
        f"No defect-free historical records found for alloy: "
        f"{casting_input['Alloy']}"
    )

    candidates = (
        alloy_data
        .drop_duplicates(subset=INPUT_FEATURES)
        .reset_index(drop=True)
    )

    model = load_model("Defect")

    probabilities = model.predict_proba(
        candidates[INPUT_FEATURES]
    )[:, 1]

    candidates["predicted_probability"] = probabilities

    candidates["parameter_distance"] = (
        calculate_parameter_distance(
            candidates=candidates,
            original_input=casting_input,
            reference_data=alloy_data,
        )
    )

    for feature in INPUT_FEATURES:
        candidates[f"{feature}_original"] = casting_input[feature]

    recommendations = build_recommendations(
        evaluated=candidates,
        baseline_probability=baseline_probability,
    )

    return {
        "target": "Defect",
        "baseline": {
            "parameters": casting_input,
            "defect_probability": baseline_probability,
        },
        "alloy": casting_input["Alloy"],
        "historical_candidates_evaluated": len(candidates),
        "recommendations": recommendations,
        "status": (
            "recommendations_found"
            if recommendations
            else "no_improved_candidate_found"
        ),
        "decision_note": (
            "Recommendations are historical process combinations "
            "ranked using the existing defect prediction model. "
            "Predicted risk reductions are not guarantees of physical "
            "defect prevention. Dataset-derived parameter ranges are "
            "not certified foundry operating limits."
        ),
    }
