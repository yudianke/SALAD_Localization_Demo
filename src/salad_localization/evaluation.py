"""Evaluate cached SALAD and NetVLAD baselines on the prepared St Lucia route."""

import argparse
import csv
from dataclasses import asdict
import gzip
import json
from math import isclose
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

import matplotlib
import torch

from prepare_dataset import EARTH_RADIUS_M, RADIUS_M, Position, distance_m, load_positions
from retrieve_salad import descriptor_backend, read_json, validate_descriptors
from verify_salad import load_rgb
from .matching.superpoint_lightglue import LocalMatcher
from .verification.ransac import RansacConfig, verify_geometry


METHODS = ("netvlad", "salad")
RECALL_K = (1, 5, 10)
VERIFY_K = 5
MAX_KEYPOINTS = 2048


def validate_dataset(prepared, raw_root):
    metadata = read_json(prepared / "metadata.json")
    if (
        metadata["frame_index_base"] != 0
        or metadata["ground_truth_radius_m"] != RADIUS_M
        or metadata["earth_radius_m"] != EARTH_RADIUS_M
    ):
        raise ValueError("Unexpected frame indexing or ground-truth distance convention.")

    frames, positions = {}, {}
    for split in ("database", "query"):
        manifest = metadata["splits"][split]
        gps_path = raw_root / metadata["source_revision"] / manifest["traversal"] / "fGPS.txt"
        gps_rows, fixes = load_positions(gps_path)
        if (
            gps_rows != manifest["gps_rows"] or gps_rows != manifest["video_frames"]
            or len(fixes) != manifest["valid_gps_rows"]
        ):
            raise ValueError(f"{split}: raw GPS and recorded video counts disagree.")

        fixes_by_id = {fix.frame_index: fix for fix in fixes}
        frames[split] = manifest["frames"]
        positions[split] = {}
        if not frames[split] or len(frames[split]) != manifest["image_count"]:
            raise ValueError(f"{split}: invalid manifest image count.")
        previous = -1
        for frame in frames[split]:
            frame_id = frame["frame_index"]
            relative_image = f"{split}/frame_{frame_id:06d}.jpg"
            expected = Position(frame_id, frame["latitude"], frame["longitude"])
            if frame_id <= previous or fixes_by_id.get(frame_id) != expected:
                raise ValueError(f"{split}: invalid frame/GPS alignment at frame {frame_id}.")
            if frame["image"] != relative_image or not (prepared / relative_image).is_file():
                raise ValueError(f"{split}: missing or misnamed image for frame {frame_id}.")
            positions[split][frame_id] = expected
            previous = frame_id

    ground_truth = {}
    for row in read_json(prepared / "ground_truth.json"):
        query_id = row["query_frame_index"]
        if query_id in ground_truth or query_id not in positions["query"]:
            raise ValueError(f"Invalid or duplicate query ID in ground truth: {query_id}")
        matches = {}
        for match in row["matches"]:
            database_id = match["database_frame_index"]
            if database_id in matches or database_id not in positions["database"]:
                raise ValueError(f"Invalid or duplicate database ID for query {query_id}: {database_id}")
            matches[database_id] = match["distance_m"]
        if row["has_match"] != bool(matches):
            raise ValueError(f"Incorrect ground-truth match flag for query {query_id}.")
        ground_truth[query_id] = matches

    if ground_truth.keys() != positions["query"].keys():
        raise ValueError("Ground truth must cover every query, including unmatched queries.")
    for query_id, query_position in positions["query"].items():
        expected = {}
        for database_id, database_position in positions["database"].items():
            distance = distance_m(query_position, database_position)
            if distance <= RADIUS_M:
                expected[database_id] = distance
        recorded = ground_truth[query_id]
        if expected.keys() != recorded.keys() or any(
            not isclose(distance, recorded[database_id], abs_tol=1e-6, rel_tol=0)
            for database_id, distance in expected.items()
        ):
            raise ValueError(f"Ground-truth radius or distance mismatch for query {query_id}.")
    return frames, ground_truth


def split_route(queries):
    # The ordered manifest samples approximately uniform distance along the route.
    start, end = len(queries) // 3, 2 * len(queries) // 3
    if not 0 < start < end < len(queries):
        raise ValueError("At least three ordered query frames are required.")
    return {
        frame["frame_index"]: (
            ("test", 0) if index < start else ("development", 1) if index < end else ("test", 2)
        )
        for index, frame in enumerate(queries)
    }


def require_cached_models():
    hub = Path(torch.hub.get_dir())
    paths = [
        hub / "serizba_salad_main" / "hubconf.py",
        hub / "facebookresearch_dinov2_main" / "hubconf.py",
        hub / "netvlad" / "VGG16-NetVLAD-Pitts30K.mat",
        *(
            hub / "checkpoints" / name
            for name in (
                "dino_salad.ckpt", "dinov2_vitb14_pretrain.pth",
                "superpoint_v1.pth", "superpoint_lightglue_v0-1_arxiv.pth",
            )
        ),
    ]
    missing = [str(path) for path in paths if not path.is_file() or path.stat().st_size == 0]
    if missing:
        raise FileNotFoundError("Required cached models are missing: " + ", ".join(missing))


def load_indexes(index_dir, database):
    entries = [{key: frame[key] for key in ("frame_index", "image")} for frame in database]
    indexes = {}
    for method in METHODS:
        path = index_dir / f"{method}_index.pt"
        cache = torch.load(path, map_location="cpu", weights_only=True)
        if cache.get("method", "salad") != method or cache["entries"] != entries:
            raise ValueError(f"{path}: method or manifest does not match the database.")
        indexes[method] = cache["descriptors"]
        validate_descriptors(indexes[method], len(entries), descriptor_backend(method)[1])
    return indexes


def elapsed(start):
    return 1000 * (perf_counter() - start)


def cuda_elapsed(start):
    torch.cuda.synchronize()
    return elapsed(start)


@torch.inference_mode()
def retrieve_queries(prepared, queries, indexes):
    rankings = {}
    setup_ms = {}
    for method, descriptors in indexes.items():
        extractor_type, dimension = descriptor_backend(method)
        start = perf_counter()
        extractor = extractor_type(batch_size=1)
        setup_ms[method] = cuda_elapsed(start)
        for query in queries:
            start = perf_counter()
            descriptor = extractor.extract(prepared / query["image"])
            descriptor_ms = cuda_elapsed(start)
            validate_descriptors(descriptor.unsqueeze(0), 1, dimension)

            start = perf_counter()
            scores = (descriptors @ descriptor).clamp(-1, 1)
            rows = torch.argsort(scores, descending=True, stable=True)[: max(RECALL_K)].tolist()
            candidates = [(index, scores[index].item()) for index in rows]
            rankings[method, query["frame_index"]] = (candidates, descriptor_ms, elapsed(start))
        del extractor
    return rankings, setup_ms


def verify_pair(matcher, query_features, reference_path, config):
    start = perf_counter()
    reference = load_rgb(reference_path)
    features = matcher.extract(reference)
    feature_ms = cuda_elapsed(start)
    start = perf_counter()
    query_points, database_points = matcher.correspondences(query_features, features)
    match_ms = cuda_elapsed(start)
    start = perf_counter()
    inliers, reason = verify_geometry(query_points, database_points, config)
    ransac_ms = elapsed(start)
    count = int(inliers.sum())
    total = len(inliers)
    return {
        "database_size_wh": list(reference.size),
        "query_xy": query_points.tolist(),
        "database_xy": database_points.tolist(),
        "inlier_mask": inliers.tolist(),
        "total_matches": total,
        "inlier_count": count,
        "inlier_ratio": count / total if total else 0.0,
        "geometry_accepted": reason == "accepted",
        "geometry_reason": reason,
        "reference_features_ms": feature_ms,
        "matching_ms": match_ms,
        "ransac_ms": ransac_ms,
    }


def score_queries(prepared, frames, rankings, splits, ground_truth, evidence, config):
    per_query, per_candidate = [], []
    start = perf_counter()
    matcher = LocalMatcher(max_keypoints=MAX_KEYPOINTS)
    matcher_setup_ms = cuda_elapsed(start)
    database = frames["database"]

    for query in frames["query"]:
        query_id = query["frame_index"]
        split, block = splits[query_id]
        start = perf_counter()
        image = load_rgb(prepared / query["image"])
        query_features = matcher.extract(image)
        query_features_ms = cuda_elapsed(start)
        pair_cache = {}
        positives = ground_truth[query_id]

        for method in METHODS:
            ranking, descriptor_ms, ranking_ms = rankings[method, query_id]
            stage = dict.fromkeys(("reference_features_ms", "matching_ms", "ransac_ms"), 0.0)
            candidates = []
            for rank, (row, similarity) in enumerate(ranking, start=1):
                reference = database[row]
                database_id = reference["frame_index"]
                record = {
                    "query_frame_index": query_id,
                    "query_image": query["image"],
                    "split": split,
                    "route_block": block,
                    "method": method,
                    "rank": rank,
                    "database_frame_index": database_id,
                    "database_image": reference["image"],
                    "similarity": similarity,
                    "gps_match": database_id in positives,
                    "gps_distance_m": positives.get(database_id),
                    "evidence_id": None,
                    "total_matches": None,
                    "inlier_count": None,
                    "inlier_ratio": None,
                    "geometry_accepted": None,
                    "geometry_reason": None,
                    **dict.fromkeys(stage),
                }
                if rank <= VERIFY_K:
                    evidence_id = f"{query_id}:{database_id}"
                    if database_id not in pair_cache:
                        pair = verify_pair(matcher, query_features, prepared / reference["image"], config)
                        evidence.write(json.dumps({
                            "evidence_id": evidence_id,
                            "query_frame_index": query_id,
                            "database_frame_index": database_id,
                            "query_size_wh": list(image.size),
                            **pair,
                        }, allow_nan=False) + "\n")
                        pair_cache[database_id] = pair
                    pair = pair_cache[database_id]
                    record["evidence_id"] = evidence_id
                    for key in (
                        "total_matches", "inlier_count", "inlier_ratio",
                        "geometry_accepted", "geometry_reason", *stage,
                    ):
                        record[key] = pair[key]
                    for key in stage:
                        stage[key] += pair[key]
                candidates.append(record)

            verified = next((candidate for candidate in candidates if candidate["geometry_accepted"]), None)
            for candidate in candidates:
                candidate["selected_retrieval"] = candidate is candidates[0]
                candidate["selected_verified"] = candidate is verified
            per_candidate.extend(candidates)

            for mode, selected in (("retrieval", candidates[0]), ("verified", verified)):
                uses_geometry = mode == "verified"
                timings = {
                    "descriptor_ms": descriptor_ms,
                    "ranking_ms": ranking_ms,
                    "query_features_ms": query_features_ms if uses_geometry else 0.0,
                    **(stage if uses_geometry else dict.fromkeys(stage, 0.0)),
                }
                per_query.append({
                    "query_frame_index": query_id,
                    "query_image": query["image"],
                    "split": split,
                    "route_block": block,
                    "method": method,
                    "mode": mode,
                    "gps_positive_count": len(positives),
                    **{
                        f"hit_at_{k}": any(candidate["gps_match"] for candidate in candidates[:k])
                        if positives else None
                        for k in RECALL_K
                    },
                    "selected_database_frame_index": selected["database_frame_index"] if selected else None,
                    "selected_rank": selected["rank"] if selected else None,
                    "accepted": selected is not None,
                    "correct": selected is not None and selected["gps_match"],
                    **timings,
                    "total_ms": sum(timings.values()),
                })
    return per_query, per_candidate, matcher_setup_ms


def divide(numerator, denominator):
    return numerator / denominator if denominator else None


def summarize(rows):
    eligible = [row for row in rows if row["gps_positive_count"]]
    accepted = [row for row in rows if row["accepted"]]
    unmatched = [row for row in rows if not row["gps_positive_count"]]
    correct = sum(row["correct"] for row in accepted)
    wrong = len(accepted) - correct
    return {
        "queries": len(rows),
        "gps_matchable_queries": len(eligible),
        "accepted": len(accepted),
        "correct_localizations": correct,
        "false_accepts": wrong,
        "rejected": len(rows) - len(accepted),
        "unmatchable_queries": len(unmatched),
        **{f"recall_at_{k}": divide(sum(row[f"hit_at_{k}"] for row in eligible), len(eligible)) for k in RECALL_K},
        "localization_accuracy": divide(correct, len(rows)),
        "accepted_match_precision": divide(correct, len(accepted)),
        "false_acceptance_rate": divide(wrong, len(rows)),
        "unmatchable_acceptance_rate": divide(sum(row["accepted"] for row in unmatched), len(unmatched)),
        "rejection_rate": divide(len(rows) - len(accepted), len(rows)),
        "mean_runtime_ms": {
            key: sum(row[key] for row in rows) / len(rows)
            for key in rows[0] if key.endswith("_ms")
        },
    }


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def save_plots(output, groups):
    matplotlib.use("Agg")
    from matplotlib import pyplot as plt
    from matplotlib.patches import Patch

    metrics = [
        ("localization_accuracy", "Localization accuracy"),
        ("accepted_match_precision", "Accepted-match precision"),
        ("false_acceptance_rate", "False acceptance rate"),
        ("rejection_rate", "Rejection rate"),
    ]
    palette = ("#176B87", "#69B8CC", "#A24D20", "#E3A06B")
    for split, results in groups.items():
        labels = [label.replace("_", " ").title() for label in results]
        fig, axes = plt.subplots(1, 3, figsize=(17, 5), layout="constrained")
        retrieval = [result for label, result in results.items() if label.endswith("_retrieval")]
        for index, result in enumerate(retrieval):
            axes[0].plot(
                RECALL_K, [result[f"recall_at_{k}"] for k in RECALL_K],
                marker="o", color=palette[index * 2], label=METHODS[index].upper(),
            )
        axes[0].set(xticks=RECALL_K, ylim=(0, 1.05), ylabel="Recall", xlabel="Rank cutoff", title="Retrieval Recall@K")
        axes[0].legend()

        for index, (label, result) in enumerate(zip(labels, results.values(), strict=True)):
            offset = (index - 1.5) * 0.18
            values = [result[key] for key, _ in metrics]
            for position, value in enumerate(values):
                if value is not None:
                    axes[1].bar(position + offset, value, width=0.17, color=palette[index])
            axes[2].barh(label, result["mean_runtime_ms"]["total_ms"], color=palette[index])
        axes[1].set_xticks(range(len(metrics)), [label for _, label in metrics], rotation=32, ha="right")
        axes[1].set(ylim=(0, 1.05), title="Localization outcomes")
        fig.legend(
            handles=[Patch(color=color, label=label) for color, label in zip(palette, labels)],
            loc="outside lower center", ncols=4,
        )
        axes[2].set(xlabel="Milliseconds per query", title="Mean pipeline runtime")
        fig.suptitle(f"{split.title()} split")
        fig.savefig(output / f"{split}_comparison.png", dpi=160)
        plt.close(fig)

def evaluate(args):
    if args.output_dir.exists():
        raise FileExistsError(f"Choose a fresh output directory: {args.output_dir}")

    frames, ground_truth = validate_dataset(args.prepared, args.raw)
    splits = split_route(frames["query"])
    indexes = load_indexes(args.index_dir, frames["database"])
    require_cached_models()
    if not torch.cuda.is_available():
        raise RuntimeError("Evaluation requires CUDA.")

    start = perf_counter()
    rankings, setup_ms = retrieve_queries(args.prepared, frames["query"], indexes)
    config = RansacConfig()
    args.output_dir.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output_dir.parent) as temporary:
        output = Path(temporary) / "evaluation"
        output.mkdir()
        with gzip.open(output / "geometry_evidence.jsonl.gz", "wt", encoding="utf-8") as evidence:
            per_query, per_candidate, matcher_setup_ms = score_queries(
                args.prepared, frames, rankings, splits, ground_truth, evidence, config
            )
        execution_ms = elapsed(start)

        groups = {}
        for split in ("development", "test"):
            groups[split] = {}
            for method in METHODS:
                for mode in ("retrieval", "verified"):
                    rows = [
                        row for row in per_query
                        if row["split"] == split and row["method"] == method and row["mode"] == mode
                    ]
                    groups[split][f"{method}_{mode}"] = summarize(rows)

        summary = {
            "validation": {
                "database_images": len(frames["database"]),
                "query_images": len(frames["query"]),
                "ground_truth_radius_m": RADIUS_M,
                "alignment": "Image IDs and coordinates checked against raw fGPS rows and manifest frame counts.",
            },
            "route_split": "Three consecutive blocks in query-frame order. Middle block is development.",
            "recall_cutoffs": list(RECALL_K),
            "geometric_verification_top_k": VERIFY_K,
            "max_keypoints": MAX_KEYPOINTS,
            "ransac": asdict(config),
            "metric_definitions": {
                "recall_at_k": "Queries with a GPS-positive result in raw Top-K / GPS-matchable queries.",
                "localization_accuracy": "GPS-correct selected matches / all queries.",
                "accepted_match_precision": "GPS-correct selected matches / accepted queries.",
                "false_acceptance_rate": "GPS-incorrect selected matches / all queries.",
                "unmatchable_acceptance_rate": "Accepted GPS-unmatchable queries / GPS-unmatchable queries.",
                "rejection_rate": "Queries without a selected match / all queries.",
            },
            "runtime": {
                "extractor_setup_ms": setup_ms,
                "matcher_setup_ms": matcher_setup_ms,
                "retrieval_and_verification_wall_ms": execution_ms,
                "notes": "GPU stages are synchronized. Per-mode stage times exclude model setup and report "
                         "writing. Shared query features and repeated candidate pairs are charged in full "
                         "to each verified method for comparable per-pipeline estimates.",
            },
            "results": groups,
        }
        write_csv(output / "per_query.csv", per_query)
        write_csv(output / "per_candidate.csv", per_candidate)
        (output / "summary.json").write_text(
            json.dumps(summary, indent=2, allow_nan=False) + "\n", encoding="utf-8"
        )
        save_plots(output, groups)
        output.rename(args.output_dir)

    print(f"Evaluation saved to {args.output_dir}")
    for split, results in groups.items():
        for pipeline, result in results.items():
            print(f"{split:<12} {pipeline:<19} accuracy {result['localization_accuracy']:.1%}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, default=Path("data/prepared"))
    parser.add_argument("--raw", type=Path, default=Path("data/raw"))
    parser.add_argument("--index-dir", type=Path, default=Path("data/retrieval"))
    parser.add_argument("--output-dir", type=Path, default=Path("data/evaluation"))
    args = parser.parse_args()
    try:
        evaluate(args)
    except (OSError, ValueError, RuntimeError, KeyError, ImportError) as error:
        parser.exit(1, f"Evaluation failed: {error}\n")


if __name__ == "__main__":
    main()
