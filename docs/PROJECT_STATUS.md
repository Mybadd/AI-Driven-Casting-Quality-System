# Project status and evaluation

CastingIQ is a local engineering showcase built around a process workbook and a separate collection of photographed pump impellers. Its validation covers each source dataset and the local software workflow.

## What runs

| Capability | Inputs and evidence |
|---|---|
| Overview and batch explorer | Committed aggregates from 13,548 workbook rows across four alloys. Six temperature bands show counts, observed outcomes and mean yield. |
| Process scoring | Three supervised classifiers and a separate Isolation Forest fitted by the preparation command. |
| Engineering review | Signed contributions for the individual casting. XGBoost supplies tree contributions and balanced logistic regression supplies coefficient × transformed-feature terms. Alloy indicators are grouped into one factor. |
| What-if and defect optimization | An editable comparison grid or a search over historical, same-alloy settings labelled defect-free. |
| History | Local SQLite storage for the original inputs, result and timestamp. |
| Visual inspection | Local grayscale, Sobel edges and exposure measurements. A compact trained CNN returns two class scores and an 8 × 8 evidence overlay. Two original held-out samples include offline inspection records. |

## Held-out process evaluation

The evaluation script trains a fresh model on 80% of the development rows and scores **2,710 held-out records per target**. It uses a target-stratified split and seed 42. The models served after preparation use the selected model families fitted on all 13,548 development rows. [Evaluation script](../src/models/decision/evaluate_final_policy.py) · [Model preparation](../src/prepare_showcase.py)

| Outcome | Model | Binary cutoff | Precision | Recall | Alert rate |
|---|---|---:|---:|---:|---:|
| Defect | XGBoost | 0.48 | 38.43% | 54.30% | 47.34% |
| Porosity | XGBoost | 0.47 | 44.48% | 59.10% | 48.78% |
| Scrap | Balanced logistic regression | 0.50 | 24.23% | 51.89% | 47.97% |

An alert in this table means the score reached the binary cutoff. Dashboard **High-risk** starts at cutoff + 0.10. **Low-risk** includes scores at or below cutoff − 0.10. Scores in between receive **Review**. For Scrap, the evaluation flagged 1,300 records at 0.50 and 315 of them had an observed Scrap label. The dashboard requires 0.60 for High-risk.

Applying the dashboard policy to the same held-out scores gives the following distribution.

| Outcome | Low-risk | Review | High-risk |
|---|---:|---:|---:|
| Defect | 18.97% | 60.00% | 21.03% |
| Porosity | 15.72% | 59.96% | 24.32% |
| Scrap | 1.14% | 97.82% | 1.03% |

For Scrap, 28 of 2,710 batches reached High-risk. Seven of the 607 batches actually labelled Scrap were among those 28.

This is internal development evidence. Earlier exploratory threshold tuning used the same fixed split. External foundry validation, calibration and physical testing of recommended adjustments remain open. Anomaly detection describes unusual inputs relative to the workbook. Image classification has its own evaluation protocol and the tabular results do not measure its performance.

## Held-out photo evaluation

The compact CNN used 832 training images, 207 validation images and 261 test images from a separate 1,300-photo collection. Perceptually similar originals were grouped before splitting. The shipped inference code scored 239 of 261 correctly. Of 156 labelled defective, 18 were missed. Four of 105 labelled acceptable were flagged. Generalization to a second factory or a different part has yet to be measured. [Training, class metrics and checkpoint fingerprint](../src/models/image/README.md)

## Reproducibility and scope

Local checks cover workbook totals, process API requests, input validation, scenario ranking, history and frontend lint/build. Model-backed integration tests use prepared artifacts. The workbook check regenerates the committed dashboard aggregates without starting a server. [Setup and verification commands](../README.md#reproduce-the-checks)

The [model comparison](../02_model_development_and_comparison.md) and [phase decision policy](../03_decision_policy_and_evaluation.md) preserve the historical experiments. The table above records the current evaluation. Shared production deployment would also require identity, access control, monitoring and an operational validation plan.
