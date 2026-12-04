
from fastapi import APIRouter, File, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from backend.app.services.image_prediction_service import (
    IMAGE_TYPES,
    PhotoTooLarge,
    UnsupportedPhotoType,
    VisionUnavailable,
    predict_casting_image,
)

router = APIRouter(prefix="/api/image", tags=["Image Analysis"])

MAX_IMAGE_SIZE = 10 * 1024 * 1024


@router.post("/predict")
async def predict_image(file: UploadFile = File(...)):
    try:
        if file.content_type not in IMAGE_TYPES.values():
            raise UnsupportedPhotoType("Upload a JPEG, PNG or WebP photograph.")
        image_bytes = await file.read(MAX_IMAGE_SIZE + 1)
        if len(image_bytes) > MAX_IMAGE_SIZE:
            raise PhotoTooLarge("The photograph exceeds the 10 MiB upload limit.")

        result = await run_in_threadpool(predict_casting_image, image_bytes, file.content_type)
        return {
            "success": True,
            "filename": file.filename,
            "analysis_type": "CNN visual inspection",
            "result": result,
        }

    except UnsupportedPhotoType as exc:
        raise HTTPException(status_code=415, detail=str(exc)) from exc
    except PhotoTooLarge as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except VisionUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    finally:
        await file.close()
