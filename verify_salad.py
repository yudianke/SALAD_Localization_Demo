"""Verify one query's Top-K candidates with local feature geometry."""

import argparse
from dataclasses import asdict
import json
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageOps

from retrieve_salad import gps_matches, rank_candidates, read_json
from src.salad_localization.matching.superpoint_lightglue import LocalMatcher
from src.salad_localization.verification.ransac import RansacConfig, verify_geometry


def load_rgb(path: Path) -> Image.Image:
    with Image.open(path) as image:
        return image.convert("RGB")


def save_correspondences(path, query, reference, pairs, title, inliers=None) -> None:
    left = ImageOps.contain(query, (640, 480))
    right = ImageOps.contain(reference, (640, 480))
    header = 48
    offset = left.width + 8
    canvas = Image.new("RGB", (offset + right.width, header + max(left.height, right.height)), "#17212b")
    canvas.paste(left, (0, header))
    canvas.paste(right, (offset, header))
    draw = ImageDraw.Draw(canvas)
    draw.multiline_text((8, 5), title, fill="white")
    for index, (point_a, point_b) in enumerate(zip(*pairs, strict=True)):
        color = "#58cfff"
        if inliers is not None:
            color = "#62ef85" if inliers[index] else "#fa6a69"

        # Map pixel centers onto the independently resized display images.
        x_a = (float(point_a[0]) + 0.5) * left.width / query.width - 0.5
        y_a = (float(point_a[1]) + 0.5) * left.height / query.height - 0.5 + header
        x_b = (float(point_b[0]) + 0.5) * right.width / reference.width - 0.5 + offset
        y_b = (float(point_b[1]) + 0.5) * right.height / reference.height - 0.5 + header
        draw.line((x_a, y_a, x_b, y_b), fill=color)
    canvas.save(path)


def verify(args: argparse.Namespace, config: RansacConfig) -> dict | None:
    metadata = read_json(args.prepared / "metadata.json")
    entries = [
        {"frame_index": frame["frame_index"], "image": frame["image"]}
        for frame in metadata["splits"]["database"]["frames"]
    ]
    if not entries:
        raise ValueError("Prepared metadata contains no database images.")
    if args.output_dir.exists():
        raise FileExistsError(f"Choose a fresh output directory: {args.output_dir}")

    candidates = rank_candidates(args, entries)
    rank_key = f"{args.method}_rank"
    method_label = "NetVLAD" if args.method == "netvlad" else "SALAD"
    # The retrieval model is no longer referenced when local matching starts.
    matcher = LocalMatcher(max_keypoints=args.max_keypoints)
    query = load_rgb(args.image)
    query_features = matcher.extract(query)
    results = []
    args.output_dir.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output_dir.parent) as temporary:
        output = Path(temporary) / "verification"
        output.mkdir()
        for rank, (entry, similarity) in enumerate(candidates, start=1):
            reference = load_rgb(args.prepared / entry["image"])
            pairs = matcher.correspondences(query_features, matcher.extract(reference))
            inliers, reason = verify_geometry(*pairs, config)
            total = len(inliers)
            count = int(inliers.sum())
            ratio = count / total if total else 0.0
            accepted = reason == "accepted"
            raw_path = output / f"rank_{rank:02d}_matches.png"
            verified_path = output / f"rank_{rank:02d}_verification.png"
            title = f"Query (left) | {method_label} #{rank} (right) | Cosine {similarity:.4f}"
            summary = f"{count}/{total} inliers ({ratio:.1%}) | {'ACCEPT' if accepted else 'REJECT'}"
            save_correspondences(raw_path, query, reference, pairs, f"{title}\n{total} matches")
            save_correspondences(
                verified_path, query, reference, pairs,
                f"{title}\n{summary} | Green: inliers; red: outliers", inliers,
            )
            results.append({
                **entry,
                rank_key: rank,
                "similarity": similarity,
                "total_matches": total,
                "inlier_count": count,
                "inlier_ratio": ratio,
                "accepted": accepted,
                "reason": reason,
                "correspondences_png": raw_path.name,
                "verification_png": verified_path.name,
            })

        winner = next((result for result in results if result["accepted"]), None)
        positives = gps_matches(args.prepared, metadata, args.image) if args.method == "salad" else None
        for result in results:
            if args.method == "salad":
                result["gps_match"] = None if positives is None else result["frame_index"] in positives
            status = "ACCEPT" if result["accepted"] else "REJECT"
            print(
                f"#{result[rank_key]} | cosine {result['similarity']:.4f} | "
                f"matches {result['total_matches']} | inliers {result['inlier_count']} | "
                f"ratio {result['inlier_ratio']:.3f} | {status} | {result['image']}"
            )
        report = {
            "query": str(args.image),
            "top_k": args.top_k,
            "max_keypoints": args.max_keypoints,
            "ransac": asdict(config),
            "selected": winner,
            "candidates": results,
        }
        (output / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        output.rename(args.output_dir)

    return winner


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--prepared", type=Path, default=Path("data/prepared"))
    parser.add_argument("--method", choices=("salad", "netvlad"), default="salad")
    parser.add_argument("--index", type=Path)
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--max-keypoints", type=int, default=2048)
    parser.add_argument("--ransac-threshold", type=float, default=2.0, help="Original-image pixels")
    parser.add_argument("--confidence", type=float, default=0.999)
    parser.add_argument("--min-inliers", type=int, default=30)
    parser.add_argument("--min-inlier-ratio", type=float, default=0.30)
    parser.add_argument("--max-iterations", type=int, default=50_000)
    args = parser.parse_args()
    if args.index is None:
        args.index = Path(f"data/retrieval/{args.method}_index.pt")
    if args.output_dir is None:
        args.output_dir = Path("data/verification_netvlad" if args.method == "netvlad" else "data/verification")

    if min(args.top_k, args.max_keypoints, args.min_inliers, args.max_iterations) < 1:
        parser.error("Top-K, max keypoints, min inliers, and max iterations must be positive.")
    if not isfinite(args.ransac_threshold) or args.ransac_threshold <= 0:
        parser.error("--ransac-threshold must be finite and positive.")
    if not 0 < args.confidence < 1 or not 0 <= args.min_inlier_ratio <= 1:
        parser.error("Confidence must be in (0, 1) and min inlier ratio in [0, 1].")

    config = RansacConfig(
        threshold_px=args.ransac_threshold,
        confidence=args.confidence,
        min_inliers=args.min_inliers,
        min_inlier_ratio=args.min_inlier_ratio,
        max_iterations=args.max_iterations,
    )
    try:
        winner = verify(args, config)
    except (OSError, ValueError, RuntimeError, KeyError, ImportError) as error:
        parser.exit(1, f"Geometric verification failed: {error}\n")

    if winner is None:
        print("No match passed geometric verification.")
    else:
        method_label = "NetVLAD" if args.method == "netvlad" else "SALAD"
        rank = winner[f"{args.method}_rank"]
        print(f"Selected {method_label} rank #{rank}: {winner['image']}")
    print(f"Saved report and PNGs to {args.output_dir}")


if __name__ == "__main__":
    main()
