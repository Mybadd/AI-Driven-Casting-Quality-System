import numpy as np
import pandas as pd
import pytest

from src.models.decision.decision_policy import classify_prediction, review_bounds
from src.models.decision.evaluate_final_policy import evaluate_predictions


def test_reported_rates_count_the_states_returned_by_inference():
    lower, upper = review_bounds(0.48)
    scores = np.array([0.2, lower, 0.48, upper, 0.9])
    labels = pd.Series([0, 1, 1, 1, 0])
    report = evaluate_predictions(labels, scores, 0.48)
    states = [classify_prediction("Defect", value)["state"] for value in scores]
    for state, key in [("High-risk", "high_risk_rate"), ("Review", "review_rate"), ("Low-risk", "low_risk_rate")]:
        assert report[key] == pytest.approx(states.count(state) / len(states))
    assert report["high_risk_precision"] == pytest.approx(1 / 2)
    assert report["high_risk_recall"] == pytest.approx(1 / 3)
