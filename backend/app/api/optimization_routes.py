
"""API routes for casting defect parameter optimization."""

from fastapi import APIRouter, HTTPException
from backend.app.schemas import CastingInput

from src.analysis.reverse_optimizer import optimize_defect_parameters


router = APIRouter(
    prefix="/api/optimization",
    tags=["optimization"],
)


@router.post("/defect")
def optimize_defect(request: CastingInput):
    """Recommend historical process settings with lower predicted defect risk."""

    casting_input = request.model_dump()

    try:
        return optimize_defect_parameters(casting_input)

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc
