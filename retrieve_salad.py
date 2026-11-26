"""Build and search a SALAD descriptor index for the prepared dataset."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageOps
import torch

from src.salad_localization.retrieval.dinov2_salad import DESCRIPTOR_DIM, SaladExtractor


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def descriptor_backend(method: str):
    if method == "netvlad":
        from src.salad_localization.retrieval import netvlad

        return netvlad.NetVLADExtractor, netvlad.DESCRIPTOR_DIM
    return SaladExtractor, DESCRIPTOR_DIM


def validate_descriptors(descriptors: torch.Tensor, count: int, dimension: int) -> None:
    if descriptors.shape != (count, dimension) or descriptors.dtype != torch.float32:
        raise ValueError("Expected one float32 descriptor per image.")
    norms = torch.linalg.vector_norm(descriptors, dim=1)
    if not torch.allclose(norms, torch.ones_like(norms), atol=1e-5, rtol=0):
        raise ValueError("Descriptors must have finite unit L2 norms.")


def build_index(
    prepared: Path, index: Path, entries: list[dict], method: str = "salad", batch_size: int = 4
) -> None:
    paths = [prepared / entry["image"] for entry in entries]
    for path in paths:
        if not path.is_file():
            raise FileNotFoundError(f"Database image not found: {path}")

    if index.is_file():
        existing = torch.load(index, map_location="cpu", weights_only=True)
        if existing.get("method", "salad") != method:
            raise ValueError(f"Index already belongs to another descriptor method: {index}")
        del existing

    extractor, dimension = descriptor_backend(method)
    descriptors = extractor(batch_size=batch_size).extract_batch(paths)
    validate_descriptors(descriptors, len(entries), dimension)
    cache = {"entries": entries, "descriptors": descriptors}
    if method != "salad":
        cache["method"] = method
    index.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=index.parent) as temporary:
        staged = Path(temporary) / index.name
        torch.save(cache, staged)
        staged.replace(index)
    print(f"Indexed {len(entries)} database images in {index}")


def gps_matches(prepared: Path, metadata: dict, query: Path) -> set[int] | None:
    """Return GPS-positive database IDs when the query is in the manifest."""
    query_path = query.resolve()
    query_id = next(
        (
            frame["frame_index"]
            for frame in metadata["splits"]["query"]["frames"]
            if (prepared / frame["image"]).resolve() == query_path
        ),
        None,
    )
    ground_truth = prepared / "ground_truth.json"
    if query_id is None or not ground_truth.is_file():
        return None

    for record in read_json(ground_truth):
        if record["query_frame_index"] == query_id:
            return {match["database_frame_index"] for match in record["matches"]}
    return None


def save_visualization(tiles: list[tuple[Path, str]], output: Path) -> None:
    columns = min(3, len(tiles))
    rows = (len(tiles) + columns - 1) // columns
    width, height = 320, 258
    canvas = Image.new("RGB", (columns * width, rows * height), "#17212b")
    draw = ImageDraw.Draw(canvas)
    for slot, (path, label) in enumerate(tiles):
        left = (slot % columns) * width
        top = (slot // columns) * height
        with Image.open(path) as image:
            photo = ImageOps.contain(
                image.convert("RGB"), (width - 20, 206), Image.Resampling.LANCZOS
            )
        canvas.paste(photo, (left + (width - photo.width) // 2, top + 10))
        draw.text((left + 10, top + 218), label, fill="white")
        draw.text((left + 10, top + 234), path.name, fill="#c8d5e0")

    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as temporary:
        staged = Path(temporary) / "results.png"
        canvas.save(staged, format="PNG")
        staged.rename(output)


def rank_candidates(args: argparse.Namespace, entries: list[dict]) -> list[tuple[dict, float]]:
    if not args.image.is_file():
        raise FileNotFoundError(f"Query image not found: {args.image}")

    cache = torch.load(args.index, map_location="cpu", weights_only=True)
    if cache["entries"] != entries:
        raise ValueError("Database index does not match the prepared manifest. Rebuild the index.")

    method = args.method
    if cache.get("method", "salad") != method:
        raise ValueError(f"Index does not contain {method} descriptors: {args.index}")

    extractor, dimension = descriptor_backend(method)
    descriptors = cache["descriptors"]
    validate_descriptors(descriptors, len(entries), dimension)
    query_descriptor = extractor(batch_size=1).extract(args.image)
    validate_descriptors(query_descriptor.unsqueeze(0), 1, dimension)

    # Dot products between unit vectors are cosine similarities.
    with torch.inference_mode():
        scores = (descriptors @ query_descriptor).clamp(-1, 1)
        ranked = torch.argsort(scores, descending=True, stable=True)[: args.top_k].tolist()

    return [(entries[row], scores[row].item()) for row in ranked]


def retrieve(args: argparse.Namespace, metadata: dict, entries: list[dict]) -> None:
    if not args.image.is_file():
        raise FileNotFoundError(f"Query image not found: {args.image}")
    if args.output.exists():
        raise FileExistsError(f"Choose a new visualization path. Already exists: {args.output}")

    candidates = rank_candidates(args, entries)

    positives = gps_matches(args.prepared, metadata, args.image) if args.method == "salad" else None
    query_label = "Query | No GPS matches in database" if positives == set() else "Query"
    tiles = [(args.image, query_label)]
    for rank, (entry, similarity) in enumerate(candidates, start=1):
        label = f"#{rank}  Cosine {similarity:.4f}"
        if positives is not None:
            label += "  |  GPS match" if entry["frame_index"] in positives else "  |  GPS non-match"
        tiles.append((args.prepared / entry["image"], label))
        print(f"{label}  |  ID {entry['frame_index']}  |  {entry['image']}")

    save_visualization(tiles, args.output)
    print(f"Saved visualization to {args.output}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, default=Path("data/prepared"))
    parser.add_argument("--method", choices=("salad", "netvlad"), default="salad")
    parser.add_argument("--index", type=Path)
    commands = parser.add_subparsers(dest="command", required=True)
    index_parser = commands.add_parser("index", help="Build the database descriptor cache")
    index_parser.add_argument("--batch-size", type=int, default=4)
    query_parser = commands.add_parser("query", help="Retrieve database images for one query")
    query_parser.add_argument("image", type=Path)
    query_parser.add_argument("--top-k", type=int, default=5)
    query_parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.index is None:
        args.index = Path(f"data/retrieval/{args.method}_index.pt")
    if args.command == "query" and args.output is None:
        args.output = Path(f"data/retrieval/{args.method}_results.png")
    if args.command == "index" and args.batch_size < 1:
        index_parser.error("--batch-size must be at least 1")
    if args.command == "query" and args.top_k < 1:
        query_parser.error("--top-k must be at least 1")

    try:
        metadata = read_json(args.prepared / "metadata.json")
        entries = [
            {"frame_index": frame["frame_index"], "image": frame["image"]}
            for frame in metadata["splits"]["database"]["frames"]
        ]
        if not entries:
            raise ValueError("Prepared metadata contains no database images.")
        if args.command == "index":
            build_index(args.prepared, args.index, entries, args.method, args.batch_size)
        else:
            retrieve(args, metadata, entries)
    except (OSError, RuntimeError, ValueError, KeyError, ImportError) as error:
        parser.exit(1, f"{args.method.upper()} retrieval failed: {error}\n")


if __name__ == "__main__":
    main()
