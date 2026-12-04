"""Load and identify the exact local artifact used by a running API process."""

from functools import lru_cache
from hashlib import file_digest
from pathlib import Path
from typing import NamedTuple

import joblib
from sklearn.pipeline import Pipeline


class LoadedArtifact(NamedTuple):
    model: Pipeline
    sha256: str


@lru_cache(maxsize=4)
def load_artifact(path: Path) -> LoadedArtifact:
    # Hold the same file open across hashing and deserialization, including during replacement.
    with path.open("rb") as stream:
        digest = file_digest(stream, "sha256").hexdigest()
        stream.seek(0)
        estimator = joblib.load(stream)
    return LoadedArtifact(estimator, digest)
