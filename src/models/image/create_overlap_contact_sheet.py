from pathlib import Path
from PIL import Image, ImageDraw
from scipy.fft import dctn
import numpy as np

ROOT = (
    Path(__file__).resolve().parents[3]
    / "data" / "image_raw" / "casting_product"
    / "casting_data" / "casting_data"
)

OUTPUT = (
    Path(__file__).resolve().parents[3]
    / "reports" / "image_model" / "visual_overlap_review.png"
)

EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}
IMAGE_SIZE = (180, 180)
MAX_PER_GROUP = 2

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
    train_files = image_paths(ROOT / "train")
    test_files = image_paths(ROOT / "test")

    print("Hashing training images...")
    train_hashes = [(p, phash(p)) for p in train_files]

    print("Finding closest training match for each test image...")
    candidates = []

    for test_path in test_files:
        test_hash = phash(test_path)
        best_distance = 65
        best_path = None

        for train_path, train_hash in train_hashes:
            d = distance(test_hash, train_hash)
            if d < best_distance:
                best_distance = d
                best_path = train_path

        if best_distance <= 4:
            candidates.append(
                (test_path.parent.name, best_distance, test_path, best_path)
            )

    # Choose up to two examples for each class and distance.
    selected = []
    for class_name in ("def_front", "ok_front"):
        for d in range(5):
            group = [
                item for item in candidates
                if item[0] == class_name and item[1] == d
            ]
            selected.extend(group[:MAX_PER_GROUP])

    if not selected:
        raise RuntimeError("No matching examples found.")

    cell_width = 390
    cell_height = 245
    columns = 2
    rows = (len(selected) + columns - 1) // columns

    sheet = Image.new(
        "RGB",
        (columns * cell_width, rows * cell_height),
        "white",
    )
    draw = ImageDraw.Draw(sheet)

    for index, (class_name, d, test_path, train_path) in enumerate(selected):
        x = (index % columns) * cell_width
        y = (index // columns) * cell_height

        draw.text(
            (x + 8, y + 5),
            f"{class_name} | pHash distance: {d}",
            fill="black",
        )

        for offset, path, label in (
            (0, test_path, "TEST"),
            (195, train_path, "TRAIN"),
        ):
            with Image.open(path) as source:
                image = source.convert("RGB")
                image.thumbnail(IMAGE_SIZE)

            sheet.paste(image, (x + offset + 5, y + 30))
            draw.text(
                (x + offset + 5, y + 215),
                f"{label}: {path.name}",
                fill="black",
            )

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUTPUT)

    print(f"\nSelected image pairs: {len(selected)}")
    print(f"Contact sheet saved to: {OUTPUT}")
    print("Original dataset images were not modified.")

if __name__ == "__main__":
    main()
