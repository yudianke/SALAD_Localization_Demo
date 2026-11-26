"""Fundamental matrix verification in original image pixels."""

from dataclasses import dataclass

import cv2
import numpy as np


@dataclass(frozen=True)
class RansacConfig:
    threshold_px: float = 2.0
    confidence: float = 0.999
    min_inliers: int = 30
    min_inlier_ratio: float = 0.30
    max_iterations: int = 50_000


def verify_geometry(
    query: np.ndarray, reference: np.ndarray, config: RansacConfig
) -> tuple[np.ndarray, str]:
    rejected = np.zeros(len(query), dtype=bool)
    # OpenCV documents a minimum of 15 points for FM_RANSAC.
    if len(query) < 15:
        return rejected, "too few correspondences for RANSAC"

    matrix, mask = cv2.findFundamentalMat(
        query, reference, cv2.FM_RANSAC,
        config.threshold_px, config.confidence, config.max_iterations,
    )
    if (
        matrix is None or matrix.shape != (3, 3) or not np.isfinite(matrix).all()
        or np.linalg.matrix_rank(matrix) < 2
        or mask is None or mask.size != len(query)
    ):
        return rejected, "no valid fundamental matrix"

    inliers = mask.ravel().astype(bool)
    if inliers.sum() < config.min_inliers:
        return inliers, "below minimum inlier count"
    if inliers.mean() < config.min_inlier_ratio:
        return inliers, "below minimum inlier ratio"
    return inliers, "accepted"

