
"""API routes for casting defect parameter optimization."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from src.analysis.reverse_optimizer import optimize_defect_parameters


router = APIRouter(
    prefix="/api/optimization",
    tags=["optimization"],
)


class OptimizationRequest(BaseModel):
    Alloy: str
    Pour_Temp: float
    Mold_Moisture: float
    Cooling_Time: float
    Riser: float


@router.post("/defect")
def optimize_defect(request: OptimizationRequest):
    """Recommend historical process settings with lower predicted defect risk."""

    casting_input = request.model_dump()

    try:
        return optimize_defect_parameters(casting_input)

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Defect optimization failed.",
        ) from exc
