"""Replay AVGR ablations on the Step 7 development split using cached evidence."""

import argparse
import csv
from dataclasses import asdict, dataclass
import gzip
import json
from math import exp, isclose, isfinite
from pathlib import Path
import re
from tempfile import TemporaryDirectory


ABLATIONS = ("baseline", "A", "AB", "ABC", "ABCE")
METHODS = ("netvlad", "salad")
MAX_RANK = 5
EVIDENCE_ID = re.compile(r'^\{"evidence_id":\s*"([0-9]+:[0-9]+)"')
PAIR_TIMES = ("reference_features_ms", "matching_ms", "ransac_ms")


@dataclass(frozen=True)
class Config:
    temperature: float = 0.1
    inlier_cap: int = 100
    a_weights: tuple = (0.60, 0.30, 0.10)
    ab_weights: tuple = (0.55, 0.25, 0.10, 0.10)
    grid_size: int = 4
    min_inliers: int = 30
    min_ratio: float = 0.30
    max_similarity_drop: float = 0.10
    relaxed_min_inliers: int = 15
    relaxed_min_similarity: float = 0.40
    relaxed_min_margin: float = 0.08
    relaxed_min_ratio: float = 0.35
    relaxed_min_coverage: float = 0.375
    early_min_inliers: int = 60
    early_min_ratio: float = 0.40
    early_min_coverage: float = 0.375
    stages: tuple = (1, 3, 5)

    def validate(self):
        for weights, size in ((self.a_weights, 3), (self.ab_weights, 4)):
            if (
                len(weights) != size or any(not isfinite(x) or x < 0 for x in weights)
                or not isclose(sum(weights), 1.0)
            ):
                raise ValueError(f"Expected {size} nonnegative weights summing to 1.")
        if not isfinite(self.temperature) or self.temperature <= 0:
            raise ValueError("temperature must be finite and positive.")
        for name in ("inlier_cap", "grid_size", "min_inliers", "relaxed_min_inliers", "early_min_inliers"):
            value = getattr(self, name)
            if type(value) is not int or value < 1:
                raise ValueError(f"{name} must be a positive integer.")
        for name in (
            "min_ratio", "relaxed_min_ratio", "relaxed_min_coverage",
            "early_min_ratio", "early_min_coverage",
        ):
            if not 0 <= getattr(self, name) <= 1:
                raise ValueError(f"{name} must be in [0, 1].")
        for name in ("max_similarity_drop", "relaxed_min_margin"):
            if not 0 <= getattr(self, name) <= 2:
                raise ValueError(f"{name} must be in [0, 2].")
        if not -1 <= self.relaxed_min_similarity <= 1:
            raise ValueError("relaxed_min_similarity must be in [-1, 1].")
        stages = tuple(self.stages)
        if (
            not stages or any(type(stage) is not int for stage in stages)
            or stages[0] < 1 or stages[-1] != MAX_RANK
            or stages != tuple(sorted(set(stages)))
        ):
            raise ValueError("stages must increase strictly and end at the cached Top 5.")


def split_rows(path, split):
    with path.open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            if row["split"] == split:
                yield row


def load_replay(source, split):
    timings = {}
    for row in split_rows(source / "per_query.csv", split):
        if row["mode"] != "verified":
            continue
        key = row["method"], int(row["query_frame_index"])
        if key in timings:
            raise ValueError(f"Duplicate {split} query: {key}")
        timings[key] = {
            stage: float(row[stage]) for stage in ("descriptor_ms", "ranking_ms", "query_features_ms")
        }

    groups = {key: [] for key in timings}
    labels = {}
    for row in split_rows(source / "per_candidate.csv", split):
        rank = int(row["rank"])
        if rank > MAX_RANK:
            continue
        key = row["method"], int(row["query_frame_index"])
        labels[key, rank] = row["gps_match"] == "True"
        groups[key].append({
            "rank": rank,
            "database_frame_index": int(row["database_frame_index"]),
            "similarity": float(row["similarity"]),
            "evidence_id": row["evidence_id"],
        })

    if not groups or set(METHODS) != {method for method, _ in groups}:
        raise ValueError(f"Expected {split} results for both NetVLAD and SALAD.")
    query_sets = [{query for name, query in groups if name == method} for method in METHODS]
    if query_sets[0] != query_sets[1]:
        raise ValueError(f"{split.title()} query IDs differ across methods.")

    wanted = set()
    for (method, query_id), candidates in groups.items():
        candidates.sort(key=lambda candidate: candidate["rank"])
        if not candidates or [c["rank"] for c in candidates] != list(range(1, len(candidates) + 1)):
            raise ValueError(f"Missing or duplicate ranks for {method} query {query_id}.")
        for candidate in candidates:
            expected_id = f"{query_id}:{candidate['database_frame_index']}"
            if candidate["evidence_id"] != expected_id or not isfinite(candidate["similarity"]):
                raise ValueError(f"Invalid cached candidate for {method} query {query_id}.")
            wanted.add(expected_id)

    evidence = {}
    with gzip.open(source / "geometry_evidence.jsonl.gz", "rt", encoding="utf-8") as stream:
        for line in stream:
            prefix = EVIDENCE_ID.match(line)
            if prefix is None or prefix[1] not in wanted:
                continue
            record = json.loads(line)
            key = record["evidence_id"]
            if key in evidence:
                raise ValueError(f"Duplicate {split} evidence: {key}")
            evidence[key] = record
    if evidence.keys() != wanted:
        raise ValueError(f"Missing geometry for {len(wanted - evidence.keys())} {split} pairs.")
    return timings, groups, evidence, labels


def load_development(source):
    return load_replay(source, "development")


def grid_occupancy(points, inliers, size, grid):
    width, height = size
    if width <= 0 or height <= 0 or len(points) != len(inliers):
        raise ValueError("Invalid image dimensions or correspondence count in geometry cache.")
    occupied = {
        (
            min(grid - 1, max(0, int(x * grid / width))),
            min(grid - 1, max(0, int(y * grid / height))),
        )
        for (x, y), inlier in zip(points, inliers, strict=True) if inlier
    }
    return len(occupied) / grid**2


def evaluate_candidate(candidate, geometry, gap, margin, ablation, config):
    count = geometry["inlier_count"]
    ratio = geometry["inlier_ratio"]
    inliers = geometry["inlier_mask"]
    coverage = min(
        grid_occupancy(geometry["query_xy"], inliers, geometry["query_size_wh"], config.grid_size),
        grid_occupancy(geometry["database_xy"], inliers, geometry["database_size_wh"], config.grid_size),
    )
    visual = exp(-gap / config.temperature)
    normal = bool(geometry["geometry_accepted"]) if ablation == "baseline" else (
        count >= config.min_inliers and ratio >= config.min_ratio
    )
    relaxed = (
        ablation in ("ABC", "ABCE")
        and candidate["rank"] == 1
        and geometry["geometry_reason"] in ("accepted", "below minimum inlier count", "below minimum inlier ratio")
        and count >= config.relaxed_min_inliers
        and candidate["similarity"] >= config.relaxed_min_similarity
        and margin is not None and margin >= config.relaxed_min_margin - 1e-12
        and ratio >= config.relaxed_min_ratio
        and coverage >= config.relaxed_min_coverage
    )
    eligible = (normal or relaxed) and (
        ablation not in ("ABC", "ABCE") or gap <= config.max_similarity_drop + 1e-12
    )
    normalized = min(count / config.inlier_cap, 1.0)
    if ablation == "baseline":
        score = None
    elif ablation == "A":
        score = sum(weight * value for weight, value in zip(
            config.a_weights, (visual, normalized, ratio), strict=True
        ))
    else:
        score = sum(weight * value for weight, value in zip(
            config.ab_weights, (visual, normalized, ratio, coverage), strict=True
        ))

    return {
        **candidate,
        "similarity_drop": gap,
        "inliers": count,
        "inlier_ratio": ratio,
        "coverage": coverage,
        "visual_score": visual,
        "score": score,
        "eligible": eligible,
        "relaxation_used": relaxed and not normal and eligible,
    }


def replay(candidates, evidence, ablation, config):
    best_similarity = candidates[0]["similarity"]
    margin = best_similarity - candidates[1]["similarity"] if len(candidates) > 1 else None
    gaps = [best_similarity - candidate["similarity"] for candidate in candidates]
    if any(gap < 0 for gap in gaps):
        raise ValueError("Cached candidates are not ordered by descending similarity.")

    examined = []
    winner = None
    stopped_early = False
    stages = config.stages if ablation == "ABCE" else (len(candidates),)
    for limit in stages:
        stop = min(limit, len(candidates))
        for index in range(len(examined), stop):
            candidate = candidates[index]
            examined.append(evaluate_candidate(
                candidate, evidence[candidate["evidence_id"]], gaps[index], margin, ablation, config
            ))
        eligible = [candidate for candidate in examined if candidate["eligible"]]
        if ablation == "baseline":
            winner = next(iter(eligible), None)
        else:
            winner = max(
                eligible, key=lambda candidate: (candidate["score"], -candidate["rank"]), default=None
            )

        if stop == len(candidates):
            break
        if (
            winner is not None
            and winner["inliers"] >= config.early_min_inliers
            and winner["inlier_ratio"] >= config.early_min_ratio
            and winner["coverage"] >= config.early_min_coverage
        ):
            # Only unseen visual similarities enter the optimistic bound.
            visual_weight = config.ab_weights[0]
            optimistic = max(
                visual_weight * exp(-gap / config.temperature) + sum(config.ab_weights[1:])
                for gap in gaps[stop:]
            )
            if winner["score"] > optimistic:
                stopped_early = True
                break
    return examined, winner, stopped_early


def collect(timings, groups, evidence, labels, config):
    per_query, per_candidate = [], []
    for (method, query_id), candidates in sorted(groups.items()):
        for ablation in ABLATIONS:
            details, winner, stopped = replay(candidates, evidence, ablation, config)
            tags = {"method": method, "query_frame_index": query_id, "ablation": ablation}
            accepted = winner is not None
            correct = accepted and labels[(method, query_id), winner["rank"]]
            runtime = {
                **timings[method, query_id],
                **{
                    stage: sum(evidence[candidate["evidence_id"]][stage] for candidate in details)
                    for stage in PAIR_TIMES
                },
            }
            per_query.append({
                **tags,
                "selected_rank": winner["rank"] if accepted else None,
                "selected_database_frame_index": winner["database_frame_index"] if accepted else None,
                "accepted": accepted,
                "correct": correct,
                "false_accept": accepted and not correct,
                "rejected": not accepted,
                "candidates_verified": len(details),
                "stopped_early": stopped,
                **runtime,
                "estimated_runtime_ms": sum(runtime.values()),
            })
            for candidate in details:
                per_candidate.append({
                    **tags, **candidate,
                    "gps_match": labels[(method, query_id), candidate["rank"]],
                    "selected": candidate is winner,
                })
    return per_query, per_candidate


def summarize(rows):
    result = {}
    for method in METHODS:
        result[method] = {}
        for ablation in ABLATIONS:
            queries = [row for row in rows if row["method"] == method and row["ablation"] == ablation]
            count = len(queries)
            correct = sum(row["correct"] for row in queries)
            accepted = sum(row["accepted"] for row in queries)
            false_accepts = accepted - correct
            rejected = count - accepted
            candidates = sum(row["candidates_verified"] for row in queries)
            result[method][ablation] = {
                "queries": count,
                "accuracy": correct / count,
                "accepted_match_precision": correct / accepted if accepted else None,
                "false_accepts": false_accepts,
                "false_acceptance_rate": false_accepts / count,
                "rejections": rejected,
                "rejection_rate": rejected / count,
                "candidates_verified": candidates,
                "mean_candidates_verified": candidates / count,
                "early_stops": sum(row["stopped_early"] for row in queries),
                "mean_estimated_runtime_ms": sum(row["estimated_runtime_ms"] for row in queries) / count,
            }
    return result


def save_plots(output, summary):
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    metrics = (
        ("accuracy", "Accuracy", "Fraction of queries"),
        ("accepted_match_precision", "Accepted-match precision", "Fraction of accepts"),
        ("false_accepts", "False accepts", "Queries"),
        ("rejections", "Rejections", "Queries"),
        ("mean_candidates_verified", "Candidates verified", "Mean per query"),
        ("mean_estimated_runtime_ms", "Estimated runtime", "Milliseconds per query"),
    )
    fig, axes = plt.subplots(2, 3, figsize=(13, 7), layout="constrained")
    for axis, (key, title, ylabel) in zip(axes.flat, metrics, strict=True):
        for method, color in zip(METHODS, ("#176B87", "#A24D20"), strict=True):
            axis.plot(
                ABLATIONS, [summary[method][name][key] for name in ABLATIONS],
                color=color, marker="o", label=method.upper(),
            )
        axis.set(title=title, ylabel=ylabel)
        axis.grid(axis="y", alpha=0.25)
    axes[0, 0].legend()
    fig.suptitle("AVGR development ablations")
    fig.savefig(output / "development_comparison.png", dpi=160)
    plt.close(fig)


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evaluation-dir", type=Path, default=Path("data/evaluation"))
    parser.add_argument("--output-dir", type=Path, default=Path("data/avgr_development"))
    parser.add_argument("--config", type=Path, help="JSON object overriding Config defaults")
    args = parser.parse_args()

    try:
        if args.output_dir.exists():
            raise FileExistsError(f"Choose a fresh output directory: {args.output_dir}")
        overrides = json.loads(args.config.read_text(encoding="utf-8")) if args.config else {}
        config = Config(**overrides)
        config.validate()
        timings, candidates, evidence, labels = load_development(args.evaluation_dir)
        per_query, per_candidate = collect(timings, candidates, evidence, labels, config)
        results = summarize(per_query)
        summary = {
            "split": "development",
            "parameters": asdict(config),
            "estimated_runtime": (
                "Cached descriptor, ranking, and query feature time plus the cached "
                "reference extraction, matching, and RANSAC times of examined candidates. "
                "This estimate excludes AVGR bookkeeping and plotting."
            ),
            "results": results,
        }

        args.output_dir.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=args.output_dir.parent) as temporary:
            output = Path(temporary) / "avgr"
            output.mkdir()
            write_csv(output / "per_query.csv", per_query)
            write_csv(output / "per_candidate.csv", per_candidate)
            (output / "summary.json").write_text(
                json.dumps(summary, indent=2, allow_nan=False) + "\n", encoding="utf-8"
            )
            save_plots(output, results)
            output.rename(args.output_dir)
    except (OSError, ValueError, KeyError, TypeError, ImportError) as error:
        parser.exit(1, f"AVGR replay failed: {error}\n")
    print(f"Development ablations saved to {args.output_dir}")


if __name__ == "__main__":
    main()
