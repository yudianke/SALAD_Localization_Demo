"""Extract global image descriptors with the official DINOv2-SALAD checkpoint."""

import argparse
from collections.abc import Iterable
from itertools import batched
from pathlib import Path

from PIL import Image
import torch
from torch.nn import functional as F
from torchvision import transforms


DESCRIPTOR_DIM = 8448
DEFAULT_BATCH_SIZE = 4


class SaladExtractor:
    """Run SALAD on CUDA and return float32 CPU descriptors in input order."""

    def __init__(self, batch_size: int = DEFAULT_BATCH_SIZE) -> None:
        if batch_size < 1:
            raise ValueError("Batch size must be at least 1.")
        if not torch.cuda.is_available():
            raise RuntimeError(
                "DINOv2-SALAD requires CUDA. Check the NVIDIA driver and the CUDA 12.8 PyTorch installation."
            )

        self.batch_size = batch_size
        self.device = torch.device("cuda", torch.cuda.current_device())
        # Match the official evaluation transform and documented input size.
        self.preprocess = transforms.Compose(
            [
                transforms.Resize((322, 322), interpolation=transforms.InterpolationMode.BILINEAR),
                transforms.ToTensor(),
                transforms.Normalize(
                    mean=(0.485, 0.456, 0.406),
                    std=(0.229, 0.224, 0.225),
                ),
            ]
        )
        self.model = torch.hub.load(
            "serizba/salad", "dinov2_salad", pretrained=True, trust_repo=True
        ).eval().to(self.device)

    def extract(self, image_path: str | Path) -> torch.Tensor:
        """Return a single descriptor with shape (8448,)."""
        return self.extract_batch([image_path])[0]

    @torch.inference_mode()
    def extract_batch(self, image_paths: Iterable[str | Path]) -> torch.Tensor:
        """Return descriptors with shape (N, 8448), processing bounded batches."""
        descriptors = []
        for paths in batched(image_paths, self.batch_size):
            images = []
            for path in paths:
                with Image.open(path) as image:
                    images.append(self.preprocess(image.convert("RGB")))

            inputs = torch.stack(images).to(self.device)
            output = self.model(inputs).float()
            if output.shape != (len(paths), DESCRIPTOR_DIM):
                raise RuntimeError(f"Unexpected SALAD output shape: {tuple(output.shape)}")
            descriptors.append(F.normalize(output, p=2, dim=1).cpu())

        if not descriptors:
            return torch.empty((0, DESCRIPTOR_DIM), dtype=torch.float32)
        return torch.cat(descriptors, dim=0)


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify CUDA SALAD extraction on one image.")
    parser.add_argument("image", type=Path, help="Path to a local image")
    args = parser.parse_args()
    if not args.image.is_file():
        parser.error(f"Image file does not exist: {args.image}")

    try:
        extractor = SaladExtractor(batch_size=1)
        descriptor = extractor.extract(args.image)
        norm = torch.linalg.vector_norm(descriptor)
        if not torch.isfinite(descriptor).all() or not torch.isclose(norm, norm.new_tensor(1.0)):
            raise RuntimeError(f"Expected a finite unit descriptor, got L2 norm {norm.item():.8f}.")
    except (OSError, RuntimeError, ValueError) as error:
        parser.exit(1, f"SALAD verification failed: {error}\n")

    print(f"GPU: {torch.cuda.get_device_name(extractor.device)}")
    print(f"PyTorch: {torch.__version__} (CUDA {torch.version.cuda})")
    print(f"Descriptor shape: {tuple(descriptor.shape)}, dtype: {descriptor.dtype}")
    print(f"L2 norm: {norm.item():.8f}")


if __name__ == "__main__":
    main()
