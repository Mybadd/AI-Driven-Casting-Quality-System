from typing import Literal

from pydantic import BaseModel, Field

from src.analysis.scenario_constraints import NUMERIC_BOUNDS


class CastingInput(BaseModel):
    Alloy: Literal["Al-Si", "Al-Si-Mg", "Al-Si-Cu", "Al-Mg"]
    Pour_Temp: float = Field(ge=NUMERIC_BOUNDS["Pour_Temp"][0], le=NUMERIC_BOUNDS["Pour_Temp"][1])
    Mold_Moisture: float = Field(ge=NUMERIC_BOUNDS["Mold_Moisture"][0], le=NUMERIC_BOUNDS["Mold_Moisture"][1])
    Cooling_Time: float = Field(ge=NUMERIC_BOUNDS["Cooling_Time"][0], le=NUMERIC_BOUNDS["Cooling_Time"][1])
    Riser: float = Field(ge=NUMERIC_BOUNDS["Riser"][0], le=NUMERIC_BOUNDS["Riser"][1])
