"""CUDA extraction with hloc's pretrained and whitened Pitts30K NetVLAD."""

from collections.abc import Iterable
from itertools import batched, groupby
from pathlib import Path

import torch
from torch.nn import functional as F


DESCRIPTOR_DIM = 4096


class NetVLADExtractor:
    def __init__(self, batch_size: int = 4) -> None:
        if batch_size < 1:
            raise ValueError("Batch size must be at least 1.")
        if not torch.cuda.is_available():
            raise RuntimeError("NetVLAD requires CUDA.")

        from hloc.extract_features import ImageDataset, confs
        from hloc.extractors.netvlad import NetVLAD

        self.device = torch.device("cuda", torch.cuda.current_device())
        self.batch_size = batch_size
        self.dataset = ImageDataset
        self.preprocessing = confs["netvlad"]["preprocessing"]
        self.model = NetVLAD(
            {"model_name": "VGG16-NetVLAD-Pitts30K", "whiten": True}
        ).eval().to(self.device)

    def extract(self, image_path: str | Path) -> torch.Tensor:
        return self.extract_batch([image_path])[0]

    @torch.inference_mode()
    def extract_batch(self, image_paths: Iterable[str | Path]) -> torch.Tensor:
        descriptors = []
        for paths in batched(image_paths, self.batch_size):
            dataset = self.dataset(
                Path.cwd(), self.preprocessing, [Path(path).resolve() for path in paths]
            )
            images = [torch.from_numpy(dataset[i]["image"]) for i in range(len(dataset))]
            # Keep hloc's aspect ratios and input order, including mixed image sizes.
            for _, group in groupby(images, key=lambda image: image.shape):
                inputs = torch.stack(list(group)).to(self.device)
                output = self.model({"image": inputs})["global_descriptor"].float()
                descriptors.append(F.normalize(output, p=2, dim=1).cpu())

        if not descriptors:
            return torch.empty((0, DESCRIPTOR_DIM), dtype=torch.float32)
        return torch.cat(descriptors)
