![CastingIQ logo on a foundry pour, with the title Casting quality analysis and visual inspection](docs/images/castingiq-banner.webp)

# CastingIQ

Investigate casting quality from two kinds of evidence. Explore observed outcomes from **13,548 batches across four alloys**, then score a new batch and see which process settings influenced the estimate. For a photographed impeller, compare surface appearance with a CNN trained on labelled casting photos.

[Quick start](#run-locally) · [Batch investigation](#walk-through-an-investigation) · [Visual inspection](#inspect-a-casting-photograph) · [Model results](#model-results) · [API reference](docs/API_DOCUMENTATION.md)

![CastingIQ overview with observed defect rates by pour temperature, yield and engineering tools](docs/images/workspace-overview.webp)

## Run locally

### Start with Docker

From the repository root, run the following with Docker Compose installed.

```sh
docker compose up --build -d --wait
```

Open [CastingIQ](http://localhost:8080), [API docs](http://localhost:8080/docs) or [model readiness](http://localhost:8080/health). A fresh checkout serves the dashboard, batch explorer and recorded photo inspections. Live scoring uses prepared files from `models/` and `data/raw/`, mounted read-only. Follow the model preparation instructions below or in the [CNN model card](src/models/image/README.md), then restart the service with `docker compose restart`. The compact CNN works in the default image.

Use `docker compose logs castingiq` to see startup messages and `docker compose down` to stop the app. SQLite history persists in a named volume. Set `CASTINGIQ_PORT` in your shell to choose a host port other than 8080.

### Explore the data in your browser

With Git and Node.js 22.12+ on the 22.x line installed, run the following commands. The overview, batch explorer, methodology and two recorded photo inspections work with the frontend alone.

```sh
git clone https://github.com/Mybadd/AI-Driven-Casting-Quality-System.git
cd AI-Driven-Casting-Quality-System/frontend
npm ci
npm run dev -- --port 5173
```

Open [CastingIQ on localhost](http://localhost:5173). In **Batch explorer**, select **Porosity**, filter to **Al-Si** and click a temperature band to see its sample count. To try the CNN demo, open **Visual inspection**, choose an impeller and select **View recorded result**. [Open visual inspection locally](http://localhost:5173/#image)

### Enable live batch scoring and saved investigations

You’ll need Python 3.13 and the development workbook from the project owner. Place `RAT_Readings(for VIT Project).xlsx` beside the repository, keep the frontend running, and open a second terminal **at the repository root**.

```sh
python -m venv .venv
```

Activate the environment in PowerShell with `.\.venv\Scripts\Activate.ps1`, or in macOS/Linux shells with `source .venv/bin/activate`. Use the active environment for the following commands.

```sh
python -m pip install -r requirements.txt
python -m src.prepare_showcase "../RAT_Readings(for VIT Project).xlsx"
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Preparation accepts another workbook path and fits the three classifiers and an Isolation Forest locally. Check that `tabular_ready` is `true` on the [readiness endpoint](http://127.0.0.1:8000/health). You can also try requests in the [interactive API reference](http://127.0.0.1:8000/docs). On subsequent Windows runs, `.\Start-CastingIQ.ps1` launches the prepared workspace.

## Walk through an investigation

### 1. Find a comparison group

Of the **2,857 Al-Si batches** poured in the 710–719 °C band, **1,000** had a positive porosity label (35.0%). Select another band or switch to Defect, Scrap or mean Yield to see how the sample size and outcome change. The chart’s black markers show the all-alloy reference for each band.

![Batch explorer filtered to Al-Si and Porosity, showing six temperature bands and the counts behind the selected 35.0% rate](docs/images/batch-explorer.webp)

### 2. Explain a single batch

Open **Batch analysis**, enter the alloy, pour temperature, mold moisture, cooling time and riser setting, then choose **Analyze casting**. The result shows three quality scores and an anomaly signal. **Inspect model factors** breaks down one score at a time. In the example below, mold moisture lowers the Scrap estimate relative to the model’s reference, while pour temperature raises it. Open a factor to read the suggested engineering check.

![Engineering review for an Al-Si batch, with signed contributions to the Scrap score and the mold moisture check expanded](docs/images/engineering-review.webp)

### 3. Compare settings and revisit the result

Use **What-if explorer** to compare a grid of temperatures and moisture levels against the same baseline. **Defect optimizer** searches recorded, same-alloy settings labelled defect-free. Transfer a candidate into Batch analysis to inspect its scores. **Analysis history** reopens the saved inputs and results from local SQLite storage.

## Inspect a casting photograph

Choose one of the two held-out impeller photographs or upload a front view of your own. Compare the original with grayscale and Sobel edges. The exposure profile reports brightness, contrast and the fraction of sampled pixels with strong edges. All three views run in the browser.

![CastingIQ visual inspection showing an original impeller photograph and the CNN's two surface-class scores](docs/images/visual-inspection.webp)

The four-layer CNN scores two appearance labels. **Class evidence** overlays the model’s coarse 8 × 8 support map so you can see which regions favored the predicted class. The map describes the classifier’s response across the frame. It cannot locate an individual flaw or establish internal porosity. The reference photographs are by Ravirajsinh Dabhi and retain their original license. [Photo credits and reuse terms](frontend/public/inspection/CREDITS.txt)

**To score new photographs**, prepare the compact checkpoint using the public image archive, then start the API. The private tabular workbook is optional for this workflow. Training uses PyTorch. Live inference uses NumPy and Pillow on a CPU. A fresh checkout includes the two recorded sample outputs, and each one is tied to its photograph and training checkpoint by SHA-256. [Training instructions and model card](src/models/image/README.md)

## Model results

The **image CNN** correctly classified **239 of 261 held-out photographs (91.57%)**. It flagged 138 of 156 labelled defects and falsely flagged four of 105 acceptable parts. The authors photographed one family of impellers in controlled lighting. Performance on other products or shop-floor cameras is unmeasured. [Vision model card](src/models/image/README.md)

The **process classifiers** were evaluated on **2,710 held-out records** per target from the development workbook. Precision is the share of flagged batches that carried the observed label. Recall is the share of all positively labelled batches that the model flagged.

| Outcome | Model | Binary cutoff | Precision | Recall |
| --- | --- | ---: | ---: | ---: |
| Defect | XGBoost | 0.48 | 38.43% | 54.30% |
| Porosity | XGBoost | 0.47 | 44.48% | 59.10% |
| Scrap | Balanced logistic regression | 0.50 | 24.23% | 51.89% |

The dashboard adds a review band around each cutoff. For Scrap, **97.82%** of held-out batches fell into Review. Earlier threshold tuning used the same fixed split. Physical trials and independent foundry validation remain open, so the comparisons are intended for engineering investigation. [Evaluation, alert rates and limitations](docs/PROJECT_STATUS.md)

## How it fits together

| Component | Responsibility |
| --- | --- |
| [React and TypeScript frontend](frontend) | Explores the aggregate snapshots, collects process inputs and displays scores, comparisons and photos. |
| [FastAPI service](backend/app) | Validates requests, serves predictions and stores completed analyses in SQLite. |
| [Process analysis](src/analysis) | Connects model scores, per-batch explanations, anomaly signals and scenario ranking. |
| [Model preparation](src/prepare_showcase.py) | Builds local training data and fits the pipelines used for live scoring. |

Vite proxies `/api` and `/health` to port 8000. Set `CASTINGIQ_API_TARGET` to change the upstream for development or preview. For a standalone frontend build, configure a same-origin reverse proxy or set `VITE_API_BASE_URL` at build time and allow the frontend origin in FastAPI. The service is designed for local use and has no authentication.

## Reproduce the checks

[GitHub Actions](.github/workflows/checks.yml) runs data-independent process, image-upload, CNN and pixel-processing tests. It also compiles Python, lints the frontend, type-checks it and builds it on pushes and pull requests.

For the full workflow, prepare the models first. From the repository root with the Python environment active, run the following commands.

```sh
python -m pytest -q
python -m src.models.decision.evaluate_final_policy
python frontend/scripts/build_batch_evidence.py "../RAT_Readings(for VIT Project).xlsx" --check
cd frontend
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser tests start their own API, preview server and isolated history database. To use an existing Chromium installation, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its executable path. Evaluation writes `reports/evaluation/final_policy/final_policy_test_results.csv`. Pass `--snapshot frontend/src/data/policy-evaluation.json` to the evaluation command to refresh the methodology page. Earlier SHAP and plotting experiments use `requirements-research.txt`.

## Documentation

[User guide](docs/USER_GUIDE.md) · [API reference](docs/API_DOCUMENTATION.md) · [Project status](docs/PROJECT_STATUS.md) · [Decision log](docs/DECISION_LOG.md) · [Development challenges](docs/challenges_faced.md)

The research notes follow the original experiments in order.

1. [Data engineering and exploratory analysis](01_data_engineering_and_eda.md)
2. [Model development and comparison](02_model_development_and_comparison.md)
3. [Decision policy and evaluation](03_decision_policy_and_evaluation.md)
4. [Explainability, anomaly detection and metallurgy](04_explainability_anomaly_and_metallurgy.md)
5. [Integrated decisions and what-if testing](05_integrated_decision_what_if_scenarios_testing.md)
