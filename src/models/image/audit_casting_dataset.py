from pathlib import Path
from collections import defaultdict
import hashlib

ROOT = (
    Path(__file__).resolve().parents[3]
    / "data"
    / "image_raw"
    / "casting_product"
    / "casting_data"
    / "casting_data"
)

SPLITS = {
    "train": ROOT / "train",
    "test": ROOT / "test",
}

EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}

def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def collect_images(folder):
    return [
        path for path in folder.rglob("*")
        if path.is_file() and path.suffix.lower() in EXTENSIONS
    ]

def main():
    hashes_by_split = defaultdict(dict)

    for split, folder in SPLITS.items():
        if not folder.exists():
            raise FileNotFoundError(f"Missing directory: {folder}")

        images = collect_images(folder)
        print(f"{split}: {len(images)} images")

        for image_path in images:
            image_hash = sha256(image_path)
            hashes_by_split[split].setdefault(image_hash, []).append(image_path)

    train_hashes = set(hashes_by_split["train"])
    test_hashes = set(hashes_by_split["test"])

    overlap = train_hashes & test_hashes

    train_duplicates = {
        h: paths for h, paths in hashes_by_split["train"].items()
        if len(paths) > 1
    }
    test_duplicates = {
        h: paths for h, paths in hashes_by_split["test"].items()
        if len(paths) > 1
    }

    print("\n--- Exact duplicate audit ---")
    print(f"Unique train images: {len(train_hashes)}")
    print(f"Unique test images: {len(test_hashes)}")
    print(f"Duplicate groups within train: {len(train_duplicates)}")
    print(f"Duplicate groups within test: {len(test_duplicates)}")
    print(f"Exact image hashes shared across train/test: {len(overlap)}")

    if overlap:
        print("\nExamples of train/test overlap:")
        for image_hash in list(overlap)[:10]:
            print(f"\nHash: {image_hash}")
            print("Train:", hashes_by_split["train"][image_hash][0])
            print("Test: ", hashes_by_split["test"][image_hash][0])

    print("\nAudit complete. No files were changed.")

if __name__ == "__main__":
    main()
