from pathlib import Path
import json
import random

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Subset
from torchvision import datasets, transforms, models
from torchvision.models import ResNet18_Weights
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix,
    classification_report,
)


# --------------------------------------------------
# Configuration
# --------------------------------------------------

SEED = 42
IMAGE_SIZE = 224
BATCH_SIZE = 16
EPOCHS = 8
LEARNING_RATE = 1e-4
VALIDATION_SIZE = 0.15
NUM_WORKERS = 0  # Windows compatibility

PROJECT_ROOT = Path(__file__).resolve().parents[3]

DATA_ROOT = (
    PROJECT_ROOT
    / "data"
    / "image_raw"
    / "casting_product"
    / "casting_data"
    / "casting_data"
)

TRAIN_DIR = DATA_ROOT / "train"
TEST_DIR = DATA_ROOT / "test"

MODEL_DIR = PROJECT_ROOT / "models" / "image"
REPORT_DIR = PROJECT_ROOT / "reports" / "image_model"

MODEL_PATH = MODEL_DIR / "casting_resnet18.pt"
REPORT_PATH = REPORT_DIR / "casting_cnn_evaluation.json"

CLASS_NAMES = ["def_front", "ok_front"]


# --------------------------------------------------
# Reproducibility
# --------------------------------------------------

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


# --------------------------------------------------
# Image transformations
# --------------------------------------------------

weights = ResNet18_Weights.DEFAULT

train_transform = transforms.Compose([
    transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
    transforms.RandomHorizontalFlip(p=0.5),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=weights.transforms().mean,
        std=weights.transforms().std,
    ),
])

eval_transform = transforms.Compose([
    transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=weights.transforms().mean,
        std=weights.transforms().std,
    ),
])


# --------------------------------------------------
# Dataset loading
# --------------------------------------------------

def load_datasets():
    if not TRAIN_DIR.exists():
        raise FileNotFoundError(f"Training directory not found: {TRAIN_DIR}")

    if not TEST_DIR.exists():
        raise FileNotFoundError(f"Test directory not found: {TEST_DIR}")

    train_dataset_augmented = datasets.ImageFolder(
        TRAIN_DIR,
        transform=train_transform,
    )

    train_dataset_eval = datasets.ImageFolder(
        TRAIN_DIR,
        transform=eval_transform,
    )

    test_dataset = datasets.ImageFolder(
        TEST_DIR,
        transform=eval_transform,
    )

    if train_dataset_augmented.classes != CLASS_NAMES:
        raise ValueError(
            f"Unexpected training classes: {train_dataset_augmented.classes}"
        )

    if test_dataset.classes != CLASS_NAMES:
        raise ValueError(
            f"Unexpected test classes: {test_dataset.classes}"
        )

    indices = np.arange(len(train_dataset_augmented))
    labels = np.array(train_dataset_augmented.targets)

    train_indices, val_indices = train_test_split(
        indices,
        test_size=VALIDATION_SIZE,
        random_state=SEED,
        stratify=labels,
    )

    train_subset = Subset(train_dataset_augmented, train_indices)
    val_subset = Subset(train_dataset_eval, val_indices)

    train_counts = np.bincount(labels[train_indices], minlength=len(CLASS_NAMES))

    return train_subset, val_subset, test_dataset, train_counts


# --------------------------------------------------
# Model
# --------------------------------------------------

def build_model():
    model = models.resnet18(weights=weights)

    # Freeze the pretrained feature extractor initially.
    for parameter in model.parameters():
        parameter.requires_grad = False

    # Fine-tune the final residual block.
    for parameter in model.layer4.parameters():
        parameter.requires_grad = True

    # Replace the final classification layer.
    input_features = model.fc.in_features
    model.fc = nn.Linear(input_features, len(CLASS_NAMES))

    return model


# --------------------------------------------------
# Evaluation
# --------------------------------------------------

def evaluate(model, loader, criterion):
    model.eval()

    total_loss = 0.0
    predictions = []
    actuals = []
    probabilities = []

    with torch.no_grad():
        for images, labels in loader:
            images = images.to(DEVICE)
            labels = labels.to(DEVICE)

            outputs = model(images)
            loss = criterion(outputs, labels)

            probs = torch.softmax(outputs, dim=1)
            predicted = torch.argmax(probs, dim=1)

            total_loss += loss.item() * images.size(0)

            predictions.extend(predicted.cpu().numpy())
            actuals.extend(labels.cpu().numpy())
            probabilities.extend(probs.cpu().numpy())

    average_loss = total_loss / len(loader.dataset)

    return (
        average_loss,
        np.array(actuals),
        np.array(predictions),
        np.array(probabilities),
    )


# --------------------------------------------------
# Training
# --------------------------------------------------

def main():
    print(f"Device: {DEVICE}")
    print(f"Dataset: {DATA_ROOT}")

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    train_data, val_data, test_data, class_counts = load_datasets()

    print(f"Classes: {CLASS_NAMES}")
    print(f"Training images: {len(train_data)}")
    print(f"Validation images: {len(val_data)}")
    print(f"Test images: {len(test_data)}")
    print(f"Training class counts: {class_counts.tolist()}")

    train_loader = DataLoader(
        train_data,
        batch_size=BATCH_SIZE,
        shuffle=True,
        num_workers=NUM_WORKERS,
    )

    val_loader = DataLoader(
        val_data,
        batch_size=BATCH_SIZE,
        shuffle=False,
        num_workers=NUM_WORKERS,
    )

    test_loader = DataLoader(
        test_data,
        batch_size=BATCH_SIZE,
        shuffle=False,
        num_workers=NUM_WORKERS,
    )

    # Class weights help reduce the effect of class imbalance.
    class_weights = len(train_data) / (
        len(class_counts) * class_counts.astype(np.float64)
    )
    class_weights = torch.tensor(
        class_weights,
        dtype=torch.float32,
        device=DEVICE,
    )

    model = build_model().to(DEVICE)

    criterion = nn.CrossEntropyLoss(weight=class_weights)

    optimizer = torch.optim.AdamW(
        filter(lambda p: p.requires_grad, model.parameters()),
        lr=LEARNING_RATE,
        weight_decay=1e-4,
    )

    best_val_loss = float("inf")
    best_epoch = 0

    for epoch in range(EPOCHS):
        model.train()
        running_loss = 0.0

        for images, labels in train_loader:
            images = images.to(DEVICE)
            labels = labels.to(DEVICE)

            optimizer.zero_grad()

            outputs = model(images)
            loss = criterion(outputs, labels)

            loss.backward()
            optimizer.step()

            running_loss += loss.item() * images.size(0)

        train_loss = running_loss / len(train_loader.dataset)

        val_loss, val_actual, val_predicted, _ = evaluate(
            model,
            val_loader,
            criterion,
        )

        val_accuracy = accuracy_score(val_actual, val_predicted)

        print(
            f"Epoch {epoch + 1}/{EPOCHS} | "
            f"Train Loss: {train_loss:.4f} | "
            f"Val Loss: {val_loss:.4f} | "
            f"Val Accuracy: {val_accuracy:.4f}"
        )

        if val_loss < best_val_loss:
            best_val_loss = val_loss
            best_epoch = epoch + 1

            torch.save(
                {
                    "model_state_dict": model.state_dict(),
                    "class_names": CLASS_NAMES,
                    "image_size": IMAGE_SIZE,
                    "best_epoch": best_epoch,
                    "validation_loss": best_val_loss,
                },
                MODEL_PATH,
            )

            print("  Saved new best model.")

    # --------------------------------------------------
    # Final evaluation on untouched test data
    # --------------------------------------------------

    print("\nLoading best validation model for final test evaluation.")

    checkpoint = torch.load(
        MODEL_PATH,
        map_location=DEVICE,
        weights_only=True,
    )

    model.load_state_dict(checkpoint["model_state_dict"])

    test_loss, y_true, y_pred, y_prob = evaluate(
        model,
        test_loader,
        criterion,
    )

    results = {
        "task": "Binary visible casting appearance classification",
        "classes": CLASS_NAMES,
        "best_epoch": best_epoch,
        "test_loss": float(test_loss),
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision_macro": float(
            precision_score(y_true, y_pred, average="macro", zero_division=0)
        ),
        "recall_macro": float(
            recall_score(y_true, y_pred, average="macro", zero_division=0)
        ),
        "f1_macro": float(
            f1_score(y_true, y_pred, average="macro", zero_division=0)
        ),
        "confusion_matrix": confusion_matrix(y_true, y_pred).tolist(),
        "classification_report": classification_report(
            y_true,
            y_pred,
            target_names=CLASS_NAMES,
            output_dict=True,
            zero_division=0,
        ),
        "test_image_count": int(len(test_data)),
        "interpretation_limit": (
            "Predictions describe visible image appearance only. "
            "They do not confirm internal defects, defect type, or root cause."
        ),
    }

    with open(REPORT_PATH, "w", encoding="utf-8") as file:
        json.dump(results, file, indent=4)

    print("\nFinal test results")
    print(json.dumps(results, indent=4))

    print(f"\nModel saved to: {MODEL_PATH}")
    print(f"Evaluation report saved to: {REPORT_PATH}")


if __name__ == "__main__":
    main()
