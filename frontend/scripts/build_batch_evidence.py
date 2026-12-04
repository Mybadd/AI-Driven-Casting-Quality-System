"""Generate the dashboard's aggregate observations from the supplied workbook.

    python frontend/scripts/build_batch_evidence.py <workbook.xlsx> [--check]

Requires openpyxl. The output contains no individual batch records.
"""

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

from openpyxl import load_workbook


OUTPUT = Path(__file__).resolve().parents[1] / "src" / "data" / "batch-evidence.json"
TARGETS = ("Defect", "Porosity", "Scrap")
LOWER_BOUNDS = range(680, 740, 10)


def rates(counts):
    return {
        target.lower() + "Rate": round(100 * counts[target] / counts["records"], 4)
        for target in TARGETS
    }


def build(workbook_path):
    workbook = load_workbook(workbook_path, read_only=True, data_only=True)
    totals = Counter()
    grouped = defaultdict(Counter)
    seen = set()
    try:
        rows = iter(workbook["Sheet1"].values)
        headers = next(rows)
        required = {"Batch", "Alloy", "Pour_Temp", "Yield", *TARGETS}
        if required.difference(headers) or len(set(headers)) != len(headers):
            raise ValueError("The workbook must have unique column names and all required fields.")
        for line, values in enumerate(rows, start=2):
            if all(value is None for value in values):
                continue
            row = dict(zip(headers, values))
            batch, alloy = row["Batch"], row["Alloy"]
            temp, observed_yield = row["Pour_Temp"], row["Yield"]
            if not batch or batch in seen or not isinstance(alloy, str) or not alloy.strip():
                raise ValueError(f"Missing alloy or missing/repeated batch on row {line}")
            if not isinstance(temp, (int, float)) or not 680 <= temp <= 740 or int(temp) != temp:
                raise ValueError(f"Expected a whole-degree temperature from 680 to 740 on row {line}")
            if not isinstance(observed_yield, (int, float)) or not 0 <= observed_yield <= 1:
                raise ValueError(f"Expected an Excel yield fraction from 0 to 1 on row {line}")
            basis_points = round(observed_yield * 10000)
            if not math.isclose(observed_yield * 10000, basis_points, abs_tol=1e-7):
                raise ValueError(f"Yield precision exceeds one basis point on row {line}")
            if any(row[target] not in ("Yes", "No") for target in TARGETS):
                raise ValueError(f"Expected Yes or No for each outcome on row {line}")
            seen.add(batch)
            band = min(int(temp) // 10 * 10, 730)
            counts = {"records": 1, "yieldBasisPointSum": basis_points}
            counts.update({target: int(row[target] == "Yes") for target in TARGETS})
            totals.update(counts)
            grouped[alloy, band].update(counts)
    finally:
        workbook.close()

    if not seen:
        raise ValueError("The worksheet contains no batch records.")
    assert sum(grouped.values(), Counter()) == totals

    overview = []
    for band in LOWER_BOUNDS:
        bucket = sum((c for (_, b), c in grouped.items() if b == band), Counter())
        label = f"{band}–{band + (10 if band == 730 else 9)}"
        entry = {"lower": band, "label": label, "records": bucket["records"]}
        entry.update(rates(bucket) if bucket["records"] else {
            target.lower() + "Rate": None for target in TARGETS
        })
        overview.append(entry)
    return {
        "summary": {
            "records": len(seen),
            "alloyCount": len({alloy for alloy, _ in grouped}),
            **rates(totals),
            "meanYield": round(totals["yieldBasisPointSum"] / (100 * len(seen)), 4),
        },
        "overviewBins": overview,
        "cells": [
            {"alloy": alloy, "band": band, **counts}
            for (alloy, band), counts in sorted(grouped.items())
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--check", action="store_true", help="Compare the saved snapshot with fresh totals.")
    args = parser.parse_args()
    snapshot = build(args.workbook)
    content = json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n"
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != content:
            parser.exit(1, "Dashboard snapshot differs from the workbook.\n")
    else:
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_text(content, encoding="utf-8", newline="\n")
    print(f"Reconciled {snapshot['summary']['records']:,} batch records.")
