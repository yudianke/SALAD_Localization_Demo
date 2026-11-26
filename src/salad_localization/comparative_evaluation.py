"""Compare frozen AVGR and the original baselines on the test route blocks."""

import argparse
from dataclasses import asdict, fields
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

import numpy as np
import torch

from verify_salad import load_rgb
from .avgr import ABLATIONS, MAX_RANK, METHODS, Config, collect, load_replay, replay, write_csv
from .evaluation import (
    MAX_KEYPOINTS, VERIFY_K, cuda_elapsed, load_indexes, require_cached_models,
    retrieve_queries, split_route, validate_dataset,
)
from .matching.superpoint_lightglue import LocalMatcher
from .verification.ransac import RansacConfig, verify_geometry


MODES = ("retrieval", "gv", "avgr")


def freeze_config(path):
    raw = path.read_bytes()
    development = json.loads(raw)
    if development["split"] != "development":
        raise ValueError("AVGR parameters must come from the development summary.")
    values = development["parameters"]
    if set(values) != {field.name for field in fields(Config)}:
        raise ValueError("Development summary must supply every AVGR parameter exactly once.")
    config = Config(**values)
    config.validate()
    return config, sha256(raw).hexdigest()


def decision(method, query_id, mode, source, winner, positives, count, runtime, early=False):
    selected = winner["database_frame_index"] if winner is not None else None
    accepted = selected is not None
    correct = accepted and selected in positives
    return {
        "method": method,
        "query_frame_index": query_id,
        "mode": mode,
        "source": source,
        "selected_database_frame_index": selected,
        "selected_rank": winner["rank"] if accepted else None,
        "accepted": accepted,
        "correct": correct,
        "false_accept": accepted and not correct,
        "rejected": not accepted,
        "candidates_verified": count,
        "stopped_early": early,
        "runtime_ms": runtime,
    }


def cached_comparison(groups, timings, ablations, ground_truth):
    predictions = []
    for (method, query_id), candidates in sorted(groups.items()):
        stage = timings[method, query_id]
        predictions.append(decision(
            method, query_id, "retrieval", "cached", candidates[0], ground_truth[query_id],
            0, stage["descriptor_ms"] + stage["ranking_ms"],
        ))
    for row in ablations:
        if row["ablation"] not in ("baseline", "ABCE"):
            continue
        method, query_id = row["method"], row["query_frame_index"]
        winner = None if not row["accepted"] else {
            "rank": row["selected_rank"],
            "database_frame_index": row["selected_database_frame_index"],
        }
        predictions.append(decision(
            method, query_id, "gv" if row["ablation"] == "baseline" else "avgr", "cached",
            winner, ground_truth[query_id], row["candidates_verified"],
            row["estimated_runtime_ms"], row["stopped_early"],
        ))
    return predictions


class LiveGeometry:
    """Compute a pair only when the replay requests its evidence."""

    def __init__(self, matcher, query_path, candidates, database_paths, ransac):
        self.matcher = matcher
        self.ransac = ransac
        image = load_rgb(query_path)
        self.query_size = image.size
        self.query_features = matcher.extract(image)
        self.paths = {candidate["evidence_id"]: database_paths[candidate["database_frame_index"]]
                      for candidate in candidates}
        self.observed = {}

    def __getitem__(self, evidence_id):
        if evidence_id not in self.observed:
            image = load_rgb(self.paths[evidence_id])
            features = self.matcher.extract(image)
            query_points, database_points = self.matcher.correspondences(self.query_features, features)
            inliers, reason = verify_geometry(query_points, database_points, self.ransac)
            count, total = int(inliers.sum()), len(inliers)
            self.observed[evidence_id] = {
                "query_size_wh": self.query_size,
                "database_size_wh": image.size,
                "query_xy": query_points,
                "database_xy": database_points,
                "inlier_mask": inliers,
                "total_matches": total,
                "inlier_count": count,
                "inlier_ratio": count / total if total else 0.0,
                "geometry_accepted": reason == "accepted",
                "geometry_reason": reason,
            }
        return self.observed[evidence_id]


def live_comparison(prepared, frames, queries, rankings, ground_truth, config):
    matcher = LocalMatcher(max_keypoints=MAX_KEYPOINTS)
    torch.cuda.synchronize()
    ransac = RansacConfig()
    database = frames["database"]
    database_paths = {frame["frame_index"]: prepared / frame["image"] for frame in database}
    predictions, candidate_rows = [], []
    for query_index, query in enumerate(queries):
        query_id = query["frame_index"]
        query_path = prepared / query["image"]
        positives = ground_truth[query_id]
        for method in METHODS:
            ranking, descriptor_ms, ranking_ms = rankings[method, query_id]
            retrieval_ms = descriptor_ms + ranking_ms
            candidates = []
            for rank, (index, similarity) in enumerate(ranking[:VERIFY_K], start=1):
                database_id = database[index]["frame_index"]
                candidates.append({
                    "rank": rank,
                    "database_frame_index": database_id,
                    "similarity": similarity,
                    "evidence_id": f"{query_id}:{database_id}",
                })
            predictions.append(decision(
                method, query_id, "retrieval", "live", candidates[0], positives, 0, retrieval_ms
            ))

            # Each timed arm computes its own local features and pairs.
            order = ("gv", "avgr") if query_index % 2 == 0 else ("avgr", "gv")
            for mode in order:
                torch.cuda.synchronize()
                start = perf_counter()
                evidence = LiveGeometry(matcher, query_path, candidates, database_paths, ransac)
                winner, stopped = None, False
                if mode == "gv":
                    for candidate in candidates:
                        item = evidence[candidate["evidence_id"]]
                        if winner is None and item["geometry_accepted"]:
                            winner = candidate
                    replay_rows = {}
                else:
                    examined, winner, stopped = replay(candidates, evidence, "ABCE", config)
                    replay_rows = {item["evidence_id"]: item for item in examined}
                local_ms = cuda_elapsed(start)

                predictions.append(decision(
                    method, query_id, mode, "live", winner, positives,
                    len(evidence.observed), retrieval_ms + local_ms, stopped,
                ))
                selected_id = winner["evidence_id"] if winner is not None else None
                for candidate in candidates:
                    key = candidate["evidence_id"]
                    if key not in evidence.observed:
                        continue
                    item = evidence.observed[key]
                    reranked = replay_rows.get(key, {})
                    candidate_rows.append({
                        "method": method, "query_frame_index": query_id, "mode": mode,
                        **candidate,
                        "gps_match": candidate["database_frame_index"] in positives,
                        **{column: item[column] for column in (
                            "total_matches", "inlier_count", "inlier_ratio", "geometry_accepted", "geometry_reason"
                        )},
                        "coverage": reranked.get("coverage"),
                        "score": reranked.get("score"),
                        "eligible": reranked.get("eligible", item["geometry_accepted"]),
                        "selected": key == selected_id,
                    })
                del evidence
    return predictions, candidate_rows


def metrics(rows, runtime_column):
    total = len(rows)
    if not total:
        raise ValueError("Cannot summarize an empty test group.")
    correct = sum(row["correct"] for row in rows)
    accepted = sum(row["accepted"] for row in rows)
    false_accepts = accepted - correct
    runtimes = [row[runtime_column] for row in rows]
    verified = sum(row["candidates_verified"] for row in rows)
    return {
        "queries": total,
        "accuracy": correct / total,
        "accepted_match_precision": correct / accepted if accepted else None,
        "false_accepts": false_accepts,
        "false_acceptance_rate": false_accepts / total,
        "rejections": total - accepted,
        "rejection_rate": (total - accepted) / total,
        "mean_runtime_ms": float(np.mean(runtimes)),
        "p95_runtime_ms": float(np.percentile(runtimes, 95)),
        "candidates_verified": verified,
        "mean_candidates_verified": verified / total,
        "early_stops": sum(row["stopped_early"] for row in rows),
    }


def compare_decisions(cached, live):
    def key(row):
        return row["method"], row["mode"], row["query_frame_index"]

    cached_by_key = {key(row): row for row in cached}
    live_by_key = {key(row): row for row in live}
    if len(cached_by_key) != len(cached) or len(live_by_key) != len(live):
        raise ValueError("Duplicate cached or live comparison predictions.")
    if cached_by_key.keys() != live_by_key.keys():
        raise ValueError("Cached and live comparison predictions do not cover the same queries.")

    rows = []
    for method, mode, query_id in sorted(cached_by_key):
        cache = cached_by_key[method, mode, query_id]
        run = live_by_key[method, mode, query_id]
        cache_id = cache["selected_database_frame_index"]
        live_id = run["selected_database_frame_index"]
        rows.append({
            "method": method, "mode": mode, "query_frame_index": query_id,
            "cached_selected_database_frame_index": cache_id,
            "live_selected_database_frame_index": live_id,
            "acceptance_agreement": cache["accepted"] == run["accepted"],
            "decision_agreement": cache_id == live_id,
            "verified_count_agreement": cache["candidates_verified"] == run["candidates_verified"],
        })
    return rows


def summarize_comparison(cached, live, ablations, agreement):
    systems = {}
    ablation_results = {}
    for method in METHODS:
        ablation_results[method] = {
            ablation: metrics([
                row for row in ablations if row["method"] == method and row["ablation"] == ablation
            ], "estimated_runtime_ms")
            for ablation in ABLATIONS
        }
        for mode in MODES:
            variant = f"{method}_{mode}"
            pairs = [row for row in agreement if row["method"] == method and row["mode"] == mode]
            systems[variant] = {
                source: metrics(
                    [row for row in rows if row["method"] == method and row["mode"] == mode],
                    "runtime_ms",
                )
                for source, rows in (("cached", cached), ("live", live))
            }
            systems[variant]["agreement"] = {
                column: sum(row[column] for row in pairs) / len(pairs)
                for column in ("decision_agreement", "acceptance_agreement", "verified_count_agreement")
            }
            systems[variant]["agreement"]["decision_disagreements"] = sum(
                not row["decision_agreement"] for row in pairs
            )
    return systems, ablation_results


def save_plots(output, systems, ablations):
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    metrics_to_plot = (
        ("accuracy", "Accuracy"),
        ("accepted_match_precision", "Accepted-match precision"),
        ("false_accepts", "False accepts"),
        ("rejections", "Rejections"),
        ("mean_runtime_ms", "Mean runtime (ms)"),
        ("p95_runtime_ms", "P95 runtime (ms)"),
        ("mean_candidates_verified", "Mean candidates verified"),
    )
    labels = [
        f"{method.upper()}{' + ' + mode.upper() if mode != 'retrieval' else ''}"
        for method in METHODS for mode in MODES
    ]
    x = np.arange(len(labels))
    figure, axes = plt.subplots(2, 4, figsize=(18, 8), layout="constrained")
    for axis, (field, title) in zip(axes.flat, metrics_to_plot):
        for source, offset, color in (("cached", -0.19, "#176B87"), ("live", 0.19, "#A24D20")):
            values = [result[source][field] for result in systems.values()]
            axis.bar(
                x + offset, [np.nan if value is None else value for value in values],
                width=0.36, label=source.title(), color=color,
            )
        axis.set_title(title)
    axes.flat[0].legend()

    agreement_axis = axes.flat[-1]
    agreement_axis.bar(x, [item["agreement"]["decision_agreement"] for item in systems.values()], color="#39715E")
    agreement_axis.set(title="Cached-vs-live decision agreement", ylim=(0, 1.05))
    for axis in axes.flat:
        axis.set_xticks(x, labels, rotation=42, ha="right")
    figure.suptitle("Test comparison | cached estimates and synchronized live timings")
    figure.savefig(output / "test_comparison.png", dpi=160)
    plt.close(figure)

    figure, axes = plt.subplots(2, 4, figsize=(15, 7), layout="constrained")
    for axis, (field, title) in zip(axes.flat, metrics_to_plot):
        for method, color in zip(METHODS, ("#176B87", "#A24D20"), strict=True):
            axis.plot(ABLATIONS, [ablations[method][name][field] for name in ABLATIONS],
                      color=color, marker="o", label=method.upper())
        axis.set_title(title)
        axis.grid(axis="y", alpha=0.25)
    axes.flat[0].legend()
    axes.flat[-1].set_visible(False)
    figure.suptitle("Frozen AVGR ablations | cached test replay")
    figure.savefig(output / "test_ablations.png", dpi=160)
    plt.close(figure)


def run(args):
    if args.output_dir.exists():
        raise FileExistsError(f"Choose a fresh output directory: {args.output_dir}")
    config, config_hash = freeze_config(args.development_summary)
    if VERIFY_K != MAX_RANK:
        raise ValueError("Cached replay and live baseline candidate limits differ.")

    timings, groups, evidence, labels = load_replay(args.evaluation_dir, "test")
    frames, ground_truth = validate_dataset(args.prepared, args.raw)
    splits = split_route(frames["query"])
    queries = [frame for frame in frames["query"] if splits[frame["frame_index"]][0] == "test"]
    if groups.keys() != {(method, query["frame_index"]) for method in METHODS for query in queries}:
        raise ValueError("Cached test query IDs do not match the prepared test route blocks.")
    database_ids = {frame["frame_index"] for frame in frames["database"]}
    for (method, query_id), candidates in groups.items():
        for candidate in candidates:
            database_id = candidate["database_frame_index"]
            positive = database_id in ground_truth[query_id]
            if database_id not in database_ids or labels[(method, query_id), candidate["rank"]] != positive:
                raise ValueError(f"Invalid cached test candidate or GPS label for query {query_id}.")

    cached_ablations, cached_candidates = collect(timings, groups, evidence, labels, config)
    cached = cached_comparison(groups, timings, cached_ablations, ground_truth)

    if not torch.cuda.is_available():
        raise RuntimeError("Live comparison requires CUDA.")
    require_cached_models()
    indexes = load_indexes(args.index_dir, frames["database"])
    rankings, _ = retrieve_queries(args.prepared, queries, indexes)
    live, live_candidates = live_comparison(args.prepared, frames, queries, rankings, ground_truth, config)

    agreement = compare_decisions(cached, live)
    systems, ablations = summarize_comparison(cached, live, cached_ablations, agreement)
    summary = {
        "split": "test",
        "frozen_parameters": asdict(config),
        "development_summary_sha256": config_hash,
        "query_count": len(queries),
        "verification_top_k": VERIFY_K,
        "max_keypoints": MAX_KEYPOINTS,
        "ransac": asdict(RansacConfig()),
        "runtime": {
            "cached": "Estimate from Step 7 stage timings for the examined candidates.",
            "live": "Synchronized wall time for retrieval plus local verification and selection, "
                    "with model setup, plotting and report writing excluded. "
                    "Both verification variants compute their own local features and pairs.",
        },
        "agreement_definition": "Same selected database frame ID, including when both reject.",
        "systems": systems,
        "cached_ablations": ablations,
    }

    args.output_dir.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output_dir.parent) as temporary:
        output = Path(temporary) / "comparison"
        output.mkdir()
        for filename, rows in (
            ("comparison_per_query.csv", cached + live),
            ("cached_ablations_per_query.csv", cached_ablations),
            ("cached_ablations_per_candidate.csv", cached_candidates),
            ("live_per_candidate.csv", live_candidates),
            ("decision_agreement.csv", agreement),
        ):
            write_csv(output / filename, rows)
        (output / "summary.json").write_text(
            json.dumps(summary, indent=2, allow_nan=False) + "\n", encoding="utf-8"
        )
        save_plots(output, systems, ablations)
        output.rename(args.output_dir)
    print(f"Test comparison saved to {args.output_dir}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--development-summary", type=Path, default=Path("data/avgr_development/summary.json"))
    parser.add_argument("--evaluation-dir", type=Path, default=Path("data/evaluation"))
    parser.add_argument("--prepared", type=Path, default=Path("data/prepared"))
    parser.add_argument("--raw", type=Path, default=Path("data/raw"))
    parser.add_argument("--index-dir", type=Path, default=Path("data/retrieval"))
    parser.add_argument("--output-dir", type=Path, default=Path("data/comparative_test"))
    args = parser.parse_args()
    try:
        run(args)
    except (OSError, ValueError, RuntimeError, KeyError, ImportError, TypeError) as error:
        parser.exit(1, f"Test comparison failed: {error}\n")


if __name__ == "__main__":
    main()
