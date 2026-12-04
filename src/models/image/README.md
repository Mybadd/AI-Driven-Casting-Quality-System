# Casting surface CNN

This binary classifier scores the visible appearance of a **front-view pump impeller**. Of 1,300 original casting photographs, 832 were used for training, 207 for model selection and 261 for testing. On the test images it identified **138 of 156** labelled defective and **101 of 105** labelled OK. These results apply to this image collection and lighting setup.

## Run the model locally

Download version 2 of **casting product image data for quality inspection**, by Ravirajsinh Dabhi with support from PILOT TECHNOCAST, Shapar, Rajkot. The original photographs carry the publisher's CC BY-NC-ND 4.0 terms. Keep the ZIP outside Git. [Dataset and attribution](https://www.kaggle.com/datasets/ravirajsinh45/real-life-industrial-dataset-of-casting-product) · [Photo license](https://creativecommons.org/licenses/by-nc-nd/4.0/)

From the repository root, activate the Python environment and run the following commands with the path to your downloaded ZIP.

```sh
python -m pip install -r requirements-vision.txt
python -m src.models.image.train_surface_cnn "/path/to/casting-product-v2.zip"
```

Training runs on CPU without pretrained weights. It reads the ZIP directly, writes the local checkpoint to `models/image/casting_surface_cnn.npz`, and saves the per-class metrics, confusion matrix, checkpoint hash and held-out filenames to `reports/image_model/surface_cnn_evaluation.json`. You can change these destinations with `--output` and `--report`.

Start FastAPI with `python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`, or restart it if it was already running. Open **Visual inspection** in the frontend. The compact checkpoint needs only NumPy and Pillow for inference. A prepared environment can also run one image from the command line.

```sh
python -m src.models.image.predict_casting_image "/path/to/impeller.jpeg"
```

When the compact checkpoint is absent, the service can load an existing `models/image/casting_resnet18.pt` using PyTorch and torchvision. Earlier ResNet training and duplicate-audit scripts remain alongside this model. The evaluation below covers the compact CNN.

## What the CNN measures

Both training and serving use the full camera-oriented frame, composite partially transparent pixels onto white, and resize grayscale input to 128 × 128 pixels. Four learned convolution blocks produce an 8 × 8 spatial feature grid. Global average pooling and a linear head produce the two class logits. The model reports a softmax score for each class.

The class-evidence overlay uses the final layer's actual weights. At each grid cell it subtracts support for the other class from support for the predicted class, keeps positive values, and scales them to the strongest cell in that photograph. Bias also contributes to the overall prediction. The overlay is coarse and its intensity is relative within one photo. It supplies no pixel-level defect location or severity.

## Data split and evaluation

The archive also includes 7,348 augmented images. Training and evaluation used only the separately supplied 512 × 512 originals from `casting_512x512/casting_512x512`. To limit near-duplicate leakage, photographs within four bits under the [project's 64-bit perceptual hash](audit_visual_duplicates.py) were grouped transitively before splitting. This produced **876 groups** with up to 15 images per group. Group-stratified splits assigned each group to exactly one partition. A separate pairwise check found zero shared file hashes across partitions and a minimum cross-partition perceptual distance of five bits.

| Source label | Train | Validation | Test |
| --- | ---: | ---: | ---: |
| Defective (`def_front`) | 501 | 124 | 156 |
| OK (`ok_front`) | 331 | 83 | 105 |
| Total | 832 | 207 | 261 |

Only training images received random rotations, flips and brightness changes. The trainer minimized class-weighted cross-entropy and selected **epoch 24 of 32** by validation loss. It evaluated that checkpoint once on the test partition using the NumPy forward pass served by the API.

| Actual label | Predicted defective | Predicted OK | Precision | Recall |
| --- | ---: | ---: | ---: | ---: |
| Defective | 138 | 18 | 97.18% | 88.46% |
| OK | 4 | 101 | 84.87% | 96.19% |

Accuracy was **91.57%** and macro F1 was **91.40%**. Eighteen defective photographs received an OK prediction. The acquisition setup, framing and background can all affect the score. Physical part IDs were unavailable to establish independence beyond perceptual grouping. This run did not evaluate other products, foundries or internal casting flaws. The class scores have no separate probability calibration.

## Reproducing this run

The split seed was 42. The recorded CPU run used Python 3.13.15, PyTorch 2.14.1, NumPy 2.5.2, Pillow 12.3.0, SciPy 1.18.1 and scikit-learn 1.9.0. Two training runs on the same machine produced identical checkpoint bytes and confusion matrices. Other software or hardware can change floating-point results. The largest absolute difference between the exported and training-runtime logits across the 261 test images was 0.0000079.

| File | SHA-256 |
| --- | --- |
| Publisher's version 2 ZIP | `a11236976a65d77edd41fa3f8a2803a583157bd7401efc5e7ef5532cf3a00437` |
| Evaluated 100,707-byte checkpoint | `d9dde58c1f262b727d29f87da3403777babeb789a779a975568b2289332d2433` |

Live predictions include the active checkpoint's SHA-256 in `result.model.sha256`. The training code, local setup and evaluation are available in Git. The model file is generated locally from the original download.

To verify both bundled demo records and the Methodology photo evaluation against the prepared checkpoint and its report, run `python -m frontend.scripts.build_inspection_example --check` from the repository root. Omit `--check` to regenerate them after intentionally changing the model.
