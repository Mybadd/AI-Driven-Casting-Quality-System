from pathlib import Path
from collections import defaultdict, Counter
from PIL import Image
from scipy.fft import dctn
import numpy as np

ROOT = (
    Path(__file__).resolve().parents[3]
    / "data" / "image_raw" / "casting_product"
    / "casting_data" / "casting_data"
)

TRAIN_DIR = ROOT / "train"
TEST_DIR = ROOT / "test"
EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}
THRESHOLD = 4

def image_paths(folder):
    return sorted(
        p for p in folder.rglob("*")
        if p.is_file() and p.suffix.lower() in EXTENSIONS
    )

def phash(path):
    with Image.open(path) as image:
        image = image.convert("L").resize(
            (32, 32), Image.Resampling.LANCZOS
        )
        pixels = np.asarray(image, dtype=np.float32)

    coefficients = dctn(pixels, type=2, norm="ortho")
    low = coefficients[:8, :8]
    median = np.median(low[1:, 1:])

    value = 0
    for bit in (low > median).flatten():
        value = (value << 1) | int(bit)

    return value

def distance(a, b):
    return (a ^ b).bit_count()

def main():
    train_files = image_paths(TRAIN_DIR)
    test_files = image_paths(TEST_DIR)

    print("Calculating training image hashes...")
    train_hashes = [(p, phash(p)) for p in train_files]

    print("Calculating test image hashes...")
    test_hashes = [(p, phash(p)) for p in test_files]

    affected = set()
    exact = set()
    near = set()
    class_counts = Counter()
    examples = defaultdict(list)

    for test_path, test_hash in test_hashes:
        best_distance = 64
        best_match = None

        for train_path, train_hash in train_hashes:
            d = distance(test_hash, train_hash)

            if d < best_distance:
                best_distance = d
                best_match = train_path

        if best_distance <= THRESHOLD:
            affected.add(test_path)
            class_counts[test_path.parent.name] += 1

            if best_distance == 0:
                exact.add(test_path)
            else:
                near.add(test_path)

            if len(examples[test_path.parent.name]) < 5:
                examples[test_path.parent.name].append(
                    (best_distance, test_path, best_match)
                )

    print("\n--- Unique test-image overlap summary ---")
    print("Total test images:", len(test_files))
    print("Unique affected test images:", len(affected))
    print("Exact perceptual matches:", len(exact))
    print("Near matches (distance 1-4):", len(near))
    print("Unaffected test images:", len(test_files) - len(affected))

    print("\nAffected images by class:")
    for class_name in sorted({p.parent.name for p in test_files}):
        print(
            f"{class_name}: "
            f"{sum(p.parent.name == class_name for p in affected)}"
        )

    print("\nRepresentative matches:")
    for class_name, pairs in examples.items():
        print(f"\n{class_name}:")
        for d, test_path, train_path in pairs:
            print(f"Distance: {d}")
            print(f"Test:  {test_path.name}")
            print(f"Train: {train_path.name}")

    print("\nAudit complete. No images were modified.")

if __name__ == "__main__":
    main()
