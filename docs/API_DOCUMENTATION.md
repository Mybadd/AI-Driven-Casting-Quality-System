# CastingIQ API

Run FastAPI on local port 8000. Explore the request schemas in [Swagger UI](http://127.0.0.1:8000/docs) or [OpenAPI JSON](http://127.0.0.1:8000/openapi.json).

| Method | Endpoint | Response or side effect |
|---|---|---|
| GET | `/` | Service name and running status |
| GET | `/health` | Status and Boolean readiness flags `tabular_ready`, `vision_ready` |
| POST | `/api/predict` | Three quality scores and states, plus the anomaly result |
| POST | `/api/analyze` | Integrated result with per-casting model factors. Saves one history record |
| POST | `/api/scenarios` | Baseline score, combination count and ranked scenarios |
| POST | `/api/optimization/defect` | Historical candidate settings for the submitted alloy |
| POST | `/api/image/predict` | Two CNN appearance scores, checkpoint identity and, for the compact CNN, a class-evidence grid |
| GET | `/api/history?limit=50&offset=0` | Total count and newest-first records in `items` |
| GET | `/api/history/{record_id}` | Stored inputs, result, UTC creation time and numeric ID |
| POST | `/api/history` | Saves a supplied pair of JSON objects named `input` and `result` |

## Process input

Send this JSON with `Content-Type: application/json` to `/api/predict`, `/api/analyze` or `/api/optimization/defect`.

```json
{
  "Alloy": "Al-Si",
  "Pour_Temp": 710,
  "Mold_Moisture": 3.0,
  "Cooling_Time": 330,
  "Riser": 1.25
}
```

| Field | Accepted values |
|---|---|
| `Alloy` | `Al-Si`, `Al-Si-Mg`, `Al-Si-Cu`, `Al-Mg` |
| `Pour_Temp` | 680–740 °C |
| `Mold_Moisture` | 2.2–4.0 |
| `Cooling_Time` | 250–450 |
| `Riser` | 1.05–1.55 |

Bounds are inclusive and describe the development data. The prediction-only response uses `predictions`. Integrated analysis uses `quality_predictions` and `engineering_reviews`. Each review includes the model, `base_log_odds` and signed factor `contribution` values. Adding the contributions to the baseline gives the unrounded batch score in log-odds. The anomaly score is a separate output.

The optimizer scores observed same-alloy candidates with a `Defect=No` label. It returns `historical_candidates_evaluated`, `baseline`, `status` and `recommendations`. A successful response can contain an empty recommendations array.

## Scenario request

Post this JSON to `/api/scenarios` to evaluate nine combinations and return the best five.

```json
{
  "target": "Defect",
  "base_input": {
    "Alloy": "Al-Si",
    "Pour_Temp": 710,
    "Mold_Moisture": 3.0,
    "Cooling_Time": 330,
    "Riser": 1.25
  },
  "parameter_grid": {
    "Pour_Temp": [700, 710, 720],
    "Mold_Moisture": [2.8, 3.0, 3.2]
  },
  "top_n": 5
}
```

Targets are `Defect`, `Porosity` and `Scrap`. The API accepts 1–4,096 combinations and `top_n` from 1 to 100. Each `probability_change` is the scenario score minus the baseline score. Multiply by 100 for percentage points.

## Inspect a photograph

With the server running and `vision_ready` true, send a multipart `file` containing a still JPEG, PNG or WebP. The limit is 10 MiB and 16,000,000 decoded pixels. From the repository root, use the bundled sample.

```sh
curl -F "file=@frontend/public/inspection/casting-sample.jpeg;type=image/jpeg" http://127.0.0.1:8000/api/image/predict
```

The response includes `success`, `filename`, `analysis_type` and `result`. In `result`, `class_probabilities` maps `def_front` and `ok_front` to softmax scores. `predicted_class` names the winning class, and `model` identifies the network, input size, class order and checkpoint SHA-256.

The compact CNN includes `activation_map` with `width`, `height`, `target` and row-major `values` from 0 to 1. Draw the grid over the entire camera-oriented photo. Each value represents relative local support for the winning class. ResNet-18 responses omit this field. Image inspection does not write to analysis history. [Model and preprocessing](../src/models/image/README.md)

## History and errors
- **History.** The database defaults to `backend/data/castingiQ_history.sqlite3`. Set `CASTINGIQ_HISTORY_DB` before starting the API to use another path. The default limit is 50 and maximum page size is 100. A missing ID returns 404.
- **Errors.** Inspect the JSON `detail` field. Invalid process inputs and scenario grids return 422. Empty, unreadable, multiframe or fully transparent images return 400. Oversized files or pixel counts return 413. An unsupported or mismatched image media type returns 415. An unavailable checkpoint returns 503. The service can be healthy while a model is unavailable.
