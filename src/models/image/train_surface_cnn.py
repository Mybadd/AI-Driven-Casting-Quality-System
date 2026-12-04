"""Train and evaluate the compact model from the original Kaggle v2 photographs."""
import argparse
from copy import deepcopy
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

import numpy as np
from PIL import Image
from sklearn.cluster import DBSCAN
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.model_selection import StratifiedGroupKFold
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from .audit_visual_duplicates import phash, THRESHOLD
from .surface_cnn import ARCHITECTURE, BLOCKS, CLASSES, COMPACT_MODEL_PATH, IMAGE_SIZE, SurfaceCNN, input_pixels


SEED = 42
EPOCHS = 32
ORIGINALS = "casting_512x512/casting_512x512"
REPORT = COMPACT_MODEL_PATH.parents[2] / "reports/image_model/surface_cnn_evaluation.json"


def load_originals(archive_path):
    names, images, labels, hashes = [], [], [], []
    with ZipFile(archive_path) as archive:
        for label, folder in enumerate(CLASSES):
            members = sorted(n for n in archive.namelist()
                             if n.rpartition("/")[0] == f"{ORIGINALS}/{folder}" and n.endswith(".jpeg"))
            if not members:
                raise ValueError(f"Missing original photographs for {folder}. Use the Kaggle v2 ZIP.")
            for name in members:
                data = archive.read(name)
                hashes.append(phash(BytesIO(data)))
                with Image.open(BytesIO(data)) as image:
                    images.append(input_pixels(image))
                names.append(name)
                labels.append(label)
    return names, torch.from_numpy(np.stack(images)), np.array(labels), hashes


def grouped_split(labels, hashes):
    # Connected components of pHash neighbours must stay in one split.
    bits = np.array([[(h >> bit) & 1 for bit in range(64)] for h in hashes], dtype=bool)
    groups = DBSCAN(eps=THRESHOLD / 64, min_samples=1, metric="hamming").fit_predict(bits)
    outer = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    development, test = next(outer.split(bits, labels, groups))
    inner = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED + 1)
    train, val = next(inner.split(bits[development], labels[development], groups[development]))
    return development[train], development[val], test, groups


class TrainingCNN(nn.Module):
    def __init__(self):
        super().__init__()
        blocks = []
        channels = 1
        for out, kernel, stride, pool in BLOCKS:
            layers = [
                nn.Conv2d(channels, out, kernel, stride=stride, padding=kernel // 2, bias=False),
                nn.BatchNorm2d(out), nn.ReLU(),
            ]
            if pool:
                layers.append(nn.MaxPool2d(2))
            blocks.append(nn.Sequential(*layers))
            channels = out
        self.blocks = nn.Sequential(*blocks)
        self.head = nn.Linear(channels, len(CLASSES))

    def forward(self, images):
        return self.head(self.blocks(images).mean(dim=(2, 3)))


def export(model, path):
    arrays = {"architecture": ARCHITECTURE, "classes": CLASSES,
              "head": model.head.weight.detach().cpu().numpy(), "head_bias": model.head.bias.detach().cpu().numpy()}
    for i, block in enumerate(model.blocks):
        conv, bn = block[:2]
        fused = torch.nn.utils.fusion.fuse_conv_bn_eval(conv, bn)
        arrays[f"kernel_{i}"] = fused.weight.detach().cpu().numpy()
        arrays[f"bias_{i}"] = fused.bias.detach().cpu().numpy()
    with path.open("wb") as output:
        np.savez_compressed(output, **arrays)


def train(archive_path, output, report_path, epochs=EPOCHS):
    torch.manual_seed(SEED)
    torch.use_deterministic_algorithms(True)
    torch.set_num_threads(min(torch.get_num_threads(), 6))
    with archive_path.open("rb") as file:
        dataset_sha = hashlib.file_digest(file, "sha256").hexdigest()
    names, images, labels, hashes = load_originals(archive_path)
    train_idx, val_idx, test_idx, groups = grouped_split(labels, hashes)
    targets = torch.from_numpy(labels).long()
    split_counts = {split: dict(zip(CLASSES, np.bincount(labels[idx], minlength=2).tolist()))
                    for split, idx in (("train", train_idx), ("validation", val_idx), ("test", test_idx))}
    print("Images by split and class:", split_counts, flush=True)
    print("First held-out image per class:",
          [names[next(i for i in test_idx if labels[i] == c)] for c in range(2)], flush=True)
    generator = torch.Generator().manual_seed(SEED)
    batches = DataLoader(TensorDataset(images[train_idx], targets[train_idx]),
                         batch_size=48, shuffle=True, generator=generator)
    model = TrainingCNN().to(memory_format=torch.channels_last)
    weights = len(train_idx) / (len(CLASSES) * np.bincount(labels[train_idx]))
    loss = nn.CrossEntropyLoss(weight=torch.tensor(weights, dtype=torch.float32))
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.0015)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)
    best_state, best_loss, best_epoch = None, float("inf"), 0

    for epoch in range(1, epochs + 1):
        model.train()
        for batch, gold in batches:
            batch = torch.rot90(batch, int(torch.randint(4, ())), dims=(2, 3))
            if torch.rand(()) < 0.5:
                batch = batch.flip(3)
            # Controlled lamp intensity changes between setups.
            gain = 0.85 + 0.30 * torch.rand(len(batch), 1, 1, 1)
            offset = 0.12 * (torch.rand(len(batch), 1, 1, 1) - 0.5)
            augmented = (batch * gain + offset).clamp(0, 1).contiguous(memory_format=torch.channels_last)
            optimizer.zero_grad(set_to_none=True)
            loss(model(augmented), gold).backward()
            optimizer.step()
        schedule.step()
        model.eval()
        with torch.inference_mode():
            logits = torch.cat([model(batch) for batch in images[val_idx].split(48)])
            val_loss = loss(logits, targets[val_idx]).item()
        if val_loss < best_loss:
            best_state, best_loss, best_epoch = deepcopy(model.state_dict()), val_loss, epoch
        print(f"Epoch {epoch}/{epochs}  validation loss {val_loss:.4f}", flush=True)

    model.load_state_dict(best_state)
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        export(model, temp_path)
        portable = SurfaceCNN(temp_path)
        # Measure the exact NumPy forward pass used by the API. Check export parity, too.
        exported = np.stack([portable.forward(images[i].numpy())[0] for i in test_idx])
        with torch.inference_mode():
            reference = torch.cat([model(batch) for batch in images[test_idx].split(48)]).numpy()
        np.testing.assert_allclose(exported, reference, atol=5e-5, rtol=2e-5)
        os.replace(temp_path, output)
    finally:
        temp_path.unlink(missing_ok=True)
    predictions = exported.argmax(axis=1)
    rows = labels[test_idx]
    with output.open("rb") as checkpoint_file:
        checkpoint_sha = hashlib.file_digest(checkpoint_file, "sha256").hexdigest()
    report = {
        "architecture": ARCHITECTURE, "input_size": IMAGE_SIZE, "classes": CLASSES,
        "checkpoint_sha256": checkpoint_sha, "torch": str(torch.__version__),
        "numpy": np.__version__,
        "dataset_sha256": dataset_sha, "seed": SEED, "epochs": epochs, "best_epoch": best_epoch,
        "pHash_max_distance": THRESHOLD, "group_count": int(len(np.unique(groups))),
        "largest_group": int(np.bincount(groups).max()), "split_counts": split_counts,
        "confusion_matrix": confusion_matrix(rows, predictions, labels=[0, 1]).tolist(),
        "classification": classification_report(rows, predictions, labels=[0, 1], target_names=CLASSES,
                                              output_dict=True, zero_division=0),
        "max_export_logit_error": float(np.abs(exported - reference).max()),
        "test_files": [names[i] for i in test_idx],
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Selected epoch {best_epoch}. Test confusion matrix {report['confusion_matrix']}.", flush=True)
    print(f"Saved {output} and {report_path}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Original casting product dataset v2 ZIP from Kaggle")
    parser.add_argument("--output", type=Path, default=COMPACT_MODEL_PATH)
    parser.add_argument("--report", type=Path, default=REPORT)
    train_args = parser.parse_args()
    train(train_args.archive, train_args.output, train_args.report)
