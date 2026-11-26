"""CUDA SuperPoint features and LightGlue correspondences."""

import numpy as np
from PIL import Image
import torch
from lightglue import LightGlue, SuperPoint
from torchvision.transforms.functional import to_tensor


class LocalMatcher:
    def __init__(self, max_keypoints: int = 2048) -> None:
        if not torch.cuda.is_available():
            raise RuntimeError("SuperPoint and LightGlue require CUDA.")
        self.device = torch.device("cuda", torch.cuda.current_device())
        self.extractor = SuperPoint(max_num_keypoints=max_keypoints).eval().to(self.device)
        self.matcher = LightGlue(features="superpoint").eval().to(self.device)

    @torch.inference_mode()
    def extract(self, image: Image.Image) -> dict:
        tensor = to_tensor(image).to(self.device)
        # LightGlue's extractor maps points back to the original pixel grid.
        return self.extractor.extract(tensor, resize=min(1024, max(image.size)))

    @torch.inference_mode()
    def correspondences(self, query: dict, reference: dict) -> tuple[np.ndarray, np.ndarray]:
        if query["keypoints"].shape[1] == 0 or reference["keypoints"].shape[1] == 0:
            empty = np.empty((0, 2), dtype=np.float32)
            return empty, empty

        pairs = self.matcher({"image0": query, "image1": reference})["matches"][0]
        return (
            query["keypoints"][0, pairs[:, 0]].cpu().numpy(),
            reference["keypoints"][0, pairs[:, 1]].cpu().numpy(),
        )

