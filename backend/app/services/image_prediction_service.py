
from functools import lru_cache
from io import BytesIO
from pickle import UnpicklingError
from zipfile import BadZipFile

from PIL import Image

from src.models.image.predict_casting_image import CastingImagePredictor
from src.models.image.surface_cnn import oriented_rgb

IMAGE_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
MAX_IMAGE_PIXELS = 16_000_000


class PhotoTooLarge(ValueError):
    pass


class UnsupportedPhotoType(ValueError):
    pass


class VisionUnavailable(RuntimeError):
    pass


@lru_cache(maxsize=1)
def get_image_predictor():
    return CastingImagePredictor()


def _loaded_predictor():
    try:
        return get_image_predictor()
    except (
        ImportError, OSError, ValueError, TypeError, RuntimeError, KeyError,
        EOFError, BadZipFile, UnpicklingError,
    ) as exc:
        raise VisionUnavailable(
            "The casting CNN could not be loaded. Prepare the image model and restart the API."
        ) from exc


def vision_ready() -> bool:
    try:
        _loaded_predictor()
    except VisionUnavailable:
        return False
    return True


def _decode_photo(image_bytes: bytes, content_type: str | None) -> Image.Image:
    if not image_bytes:
        raise ValueError("The uploaded photograph is empty.")

    try:
        with Image.open(BytesIO(image_bytes)) as source:
            mime = IMAGE_TYPES.get(source.format)
            if not mime or (content_type is not None and mime != content_type):
                raise UnsupportedPhotoType("The file must contain a JPEG, PNG or WebP image matching its media type.")
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise PhotoTooLarge("Choose a photograph of 16 megapixels or fewer.")
            if getattr(source, "n_frames", 1) != 1:
                raise ValueError("Choose a single still photograph.")
            source.verify()

        # Verification consumes the decoder. Reopen before applying camera orientation.
        with Image.open(BytesIO(image_bytes)) as source:
            rgb = oriented_rgb(source)
            return source.copy() if rgb is source else rgb

    except Image.DecompressionBombError as exc:
        raise PhotoTooLarge("Choose a photograph of 16 megapixels or fewer.") from exc
    except (OSError, SyntaxError) as exc:
        raise ValueError("The photograph could not be decoded.") from exc


def predict_casting_image(image_bytes: bytes, content_type: str | None = None) -> dict:
    with _decode_photo(image_bytes, content_type) as image:
        return _loaded_predictor().predict(image)
