
from functools import lru_cache
from io import BytesIO

from PIL import Image, UnidentifiedImageError

from src.models.image.predict_casting_image import CastingImagePredictor


@lru_cache(maxsize=1)
def get_image_predictor():
    """Load the CNN model once and reuse it for subsequent predictions."""
    return CastingImagePredictor()


def predict_casting_image(image_bytes: bytes) -> dict:
    """Validate uploaded image bytes and return CNN prediction."""
    if not image_bytes:
        raise ValueError("The uploaded image is empty.")

    try:
        image = Image.open(BytesIO(image_bytes))
        image.verify()

        # Reopen after verify because verification consumes the image stream.
        image = Image.open(BytesIO(image_bytes))
        image.load()

    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Invalid or unsupported image file.") from exc

    predictor = get_image_predictor()
    return predictor.predict(image)
