"""Creative-2 interactive visual localization demo."""

from math import exp

import pandas as pd
from PIL import Image, ImageDraw, ImageOps
import streamlit as st

from src.salad_localization.avgr import grid_occupancy
from src.salad_localization.demo_live import (
    DATA, METHOD_LABELS, MODE_LABELS, PREPARED, PRESETS, cached_case, frozen_config,
    live_query, manifest, read_saved,
)
from src.salad_localization.evaluation import VERIFY_K
from src.salad_localization.verification.ransac import RansacConfig


st.set_page_config(page_title="Creative-2 | Visual Localization", layout="wide")
st.markdown("""
<style>
:root { --demo-accent: #0e7490; }
[data-testid="stMainBlockContainer"] { max-width: 1320px; padding-top: 2rem; }
.demo-hero {
    color: #f8fafc; border-radius: 16px; padding: clamp(1.1rem, 4vw, 2.2rem);
    background: linear-gradient(115deg, #0b2036, #123c51 68%, #125c69);
    margin-bottom: 1.4rem;
}
.demo-hero h1 { margin: .15rem 0 .4rem; padding: 0; font-size: clamp(1.65rem, 4vw, 2.65rem); }
.demo-hero p { margin: 0; max-width: 53rem; color: #d6ebf3; }
.demo-hero small { color: #a8e1ee; letter-spacing: .06em; }
[data-testid="stSidebar"] h1 { font-size: 1.4rem; }
[data-testid="stMetricValue"] { font-size: clamp(1.15rem, 3vw, 1.75rem); }
</style>
""", unsafe_allow_html=True)


PAGES = {
    "Live Demo": "Localize a query image against the prepared St Lucia reference route.",
    "Geometric Verification": "Inspect correspondences, RANSAC decisions, and inlier coverage.",
    "AVGR": "See how visual retrieval and geometry work together to select a match.",
    "Results": "Compare previously saved development and test experiments.",
    "Theory": "Connect visual place recognition to camera geometry and localization.",
}
PUBLIC_ABLATIONS = {"baseline": "Baseline", "A": "A", "AB": "AB", "ABC": "ABC", "ABCE": "ABCD"}


def source_label(name, description):
    st.caption(f"**{name}** · {description}")


def metric_row(items):
    for column, (label, value) in zip(st.columns(len(items)), items, strict=True):
        column.metric(label, value)


def display_rankings(result):
    rows = []
    for item in result["candidates"][:result["display_k"]]:
        pair = result["observed"].get(item["evidence_id"])
        avgr = next((row for row in result["details"] if row["rank"] == item["rank"]), None)
        status = "Retrieval only" if result["mode"] == "retrieval" else "Unverified"
        if avgr is not None:
            status = "Eligible" if avgr["eligible"] else "Rejected"
        elif pair is not None:
            status = "Accepted" if pair["geometry_accepted"] else "Rejected"
        winner = result["winner"]
        rows.append({
            "Rank": item["rank"], "Reference ID": item["database_frame_index"],
            "Cosine": round(item["similarity"], 4),
            "Status": status, "Inliers": pair["inlier_count"] if pair else None,
            "AVGR score": round(avgr["score"], 4) if avgr else None,
            "Selected": winner is not None and winner["rank"] == item["rank"],
        })
    st.dataframe(rows, hide_index=True, width="stretch")
    candidates = result["candidates"][:result["display_k"]]
    for start in range(0, len(candidates), 3):
        batch = candidates[start:start + 3]
        for column, item in zip(st.columns(len(batch)), batch, strict=True):
            with column:
                st.image(str(PREPARED / item["image"]), width="stretch")
                st.caption(
                    f"Rank {item['rank']} · Frame {item['database_frame_index']} · "
                    f"Cosine {item['similarity']:.4f}"
                )


def live_page():
    source_label("Live inference", "Runs on CUDA when you select Localize image.")
    try:
        query_frames = {item["frame_index"]: item for item in manifest()["query"]["frames"]}
    except (OSError, KeyError, ValueError) as error:
        st.error(f"Prepared dataset is unavailable. {error}")
        return

    source = st.radio("Query source", ("Preset case study", "Prepared dataset", "Upload"), horizontal=True)
    frame, upload = None, None
    if source == "Upload":
        upload = st.file_uploader("Query image", type=["jpg", "jpeg", "png", "webp"])
    else:
        ids = [frame_id for frame_id in PRESETS if frame_id in query_frames] if source == "Preset case study" else list(query_frames)
        if not ids:
            st.warning("No queries are available for this source.")
            return
        frame = query_frames[st.selectbox("Query frame", ids, format_func=lambda item: f"Frame {item}")]
    if frame is not None:
        with st.expander("Preview query"):
            st.image(str(PREPARED / frame["image"]), caption=f"Frame {frame['frame_index']}", width=350)
    with st.form("live_controls", border=True):
        method_column, mode_column, result_column = st.columns([1, 1.4, 1])
        method = method_column.selectbox("Descriptor", tuple(METHOD_LABELS), format_func=METHOD_LABELS.get)
        mode = mode_column.selectbox("Pipeline", tuple(MODE_LABELS), format_func=MODE_LABELS.get)
        top_k = result_column.slider("Top-K displayed", 1, 10, 5)
        st.caption(f"Local verification uses the original Top-{VERIFY_K} shortlist. AVGR can stop before the shortlist is exhausted.")
        submitted = st.form_submit_button("Localize image", type="primary")

    if submitted:
        if frame is None and upload is None:
            st.warning("Upload an image to begin.")
        else:
            st.session_state.pop("live_result", None)
            try:
                with st.spinner("Running the selected localization pipeline…"):
                    st.session_state["live_result"] = live_query(
                        method, mode, top_k, frame,
                        upload.getvalue() if upload is not None else None,
                        upload.name if upload is not None else None,
                    )
            except (OSError, RuntimeError, ValueError, ImportError, KeyError) as error:
                st.error(f"Localization failed. {error}")

    result = st.session_state.get("live_result")
    if result is None:
        return
    st.subheader("Latest live run")
    st.caption(f"{result['query_label']} · {METHOD_LABELS[result['method']]} · {MODE_LABELS[result['mode']]}")
    winner = result["winner"]
    metric_row([
        ("Measured latency", f"{sum(result['runtime'].values()):.1f} ms"),
        ("Verified candidates", str(len(result["observed"]))),
        ("Selected reference", str(winner["database_frame_index"]) if winner else "No match"),
    ])
    query_column, match_column = st.columns(2)
    query_column.image(result["query_image"], caption="Query", width="stretch")
    if winner:
        match_column.image(str(PREPARED / winner["image"]), caption=f"Selected · rank {winner['rank']}", width="stretch")
    else:
        match_column.info("The pipeline rejected all examined candidates.")
    with st.expander("Measured runtime by stage"):
        st.dataframe([
            {"Stage": stage, "Milliseconds": round(value, 2)}
            for stage, value in result["runtime"].items()
        ], hide_index=True, width="stretch")
        st.caption("CUDA stages are synchronized. Model loading, device transfers of model weights, and rendering are excluded.")
    st.subheader("Top-K retrieval")
    display_rankings(result)


def original_to_display(point, original, display):
    return tuple(
        (float(value) + 0.5) * side / source - 0.5
        for value, source, side in zip(point, original, display, strict=True)
    )


def correspondence_view(query, reference, pair, show_outliers):
    left = ImageOps.contain(query, (600, 420))
    right = ImageOps.contain(reference, (600, 420))
    offset = left.width + 12
    canvas = Image.new("RGB", (offset + right.width, max(left.height, right.height)), "#102237")
    canvas.paste(left, (0, 0))
    canvas.paste(right, (offset, 0))
    draw = ImageDraw.Draw(canvas, "RGBA")
    points = zip(pair["query_xy"], pair["database_xy"], pair["inlier_mask"], strict=True)
    for first, second, inlier in sorted(points, key=lambda point: bool(point[2])):
        if not inlier and not show_outliers:
            continue
        color = (86, 244, 174, 220) if inlier else (244, 104, 99, 110)
        start_x, start_y = original_to_display(first, pair["query_size_wh"], left.size)
        end_x, end_y = original_to_display(second, pair["database_size_wh"], right.size)
        draw.line((start_x, start_y, end_x + offset, end_y), fill=color, width=1)
        for x, y in ((start_x, start_y), (end_x + offset, end_y)):
            draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=color)
    return canvas


def coverage_view(image, points, pair, size, grid):
    displayed = ImageOps.contain(image, (620, 440))
    draw = ImageDraw.Draw(displayed, "RGBA")
    width, height = displayed.size
    occupied = set()
    for (x, y), inlier in zip(points, pair["inlier_mask"], strict=True):
        if inlier:
            occupied.add((min(grid - 1, max(0, int(x * grid / size[0]))),
                          min(grid - 1, max(0, int(y * grid / size[1])))))
    for col in range(grid):
        for row in range(grid):
            bounds = (col * width / grid, row * height / grid,
                      (col + 1) * width / grid - 1, (row + 1) * height / grid - 1)
            fill = (35, 210, 143, 88) if (col, row) in occupied else None
            draw.rectangle(bounds, fill=fill, outline=(246, 251, 255, 235), width=1)
    return displayed


def geometry_page():
    source = st.radio("Evidence source", ("Latest live run", "Cached preset"), horizontal=True)
    if source == "Latest live run":
        result = st.session_state.get("live_result")
        if not result or not result["observed"]:
            st.info("Run Geometric verification or AVGR on the Live Demo page to inspect live geometry.")
            return
    else:
        choice, method_choice = st.columns(2)
        query_id = choice.selectbox("Preset frame", PRESETS, key="geometry_preset")
        method = method_choice.selectbox("Cached descriptor", tuple(METHOD_LABELS), format_func=METHOD_LABELS.get)
        try:
            result = cached_case(query_id, method)
        except (OSError, ValueError, KeyError) as error:
            st.info(f"Cached evidence is unavailable for this case. {error}")
            return
    source_label(result["source"], f"{result['query_label']} · {METHOD_LABELS[result['method']]}")
    candidates = {item["rank"]: item for item in result["candidates"] if item["evidence_id"] in result["observed"]}
    if not candidates:
        st.info("There are no examined candidates for this case.")
        return
    rank = st.selectbox("Examined candidate", list(candidates), format_func=lambda rank: f"Rank {rank} · Frame {candidates[rank]['database_frame_index']}")
    item = candidates[rank]
    pair = result["observed"][item["evidence_id"]]
    with Image.open(PREPARED / item["image"]) as source_image:
        reference = source_image.convert("RGB")
    query = result["query_image"]
    st.subheader("Feature correspondences")
    metric_row([
        ("LightGlue matches", pair["total_matches"]), ("RANSAC inliers", pair["inlier_count"]),
        ("Inlier ratio", f"{pair['inlier_ratio']:.1%}"), ("Normal GV", "Accepted" if pair["geometry_accepted"] else "Rejected"),
    ])
    show_outliers = st.checkbox("Show outliers", value=True)
    st.image(correspondence_view(query, reference, pair, show_outliers), width="stretch")
    st.caption("Query left · Reference right · Green marks RANSAC inliers · Red marks outliers")
    st.write(f"**Normal verification decision** · {pair['geometry_reason'].capitalize()}.")
    detail = next((entry for entry in result["details"] if entry["rank"] == rank), None)
    if detail is not None:
        st.write("**AVGR decision** · " + candidate_reason(detail, pair, result["config"]))
    if "gps_match" in item:
        st.caption(f"GPS evaluation label: {'match' if item['gps_match'] else 'non-match'}.")

    st.subheader("Spatial inlier coverage")
    cfg = result.get("config")
    if cfg is None:
        try:
            cfg = frozen_config()
        except (OSError, KeyError, ValueError, TypeError):
            cfg = None
    grid = cfg.grid_size if cfg else 4
    values = []
    for column, (label, image, points, size) in zip(st.columns(2), (
        ("Query", query, pair["query_xy"], pair["query_size_wh"]),
        ("Reference", reference, pair["database_xy"], pair["database_size_wh"]),
    ), strict=True):
        occupied = grid_occupancy(points, pair["inlier_mask"], size, grid)
        values.append(occupied)
        column.image(coverage_view(image, points, pair, size, grid),
                     caption=f"{label} · {round(occupied * grid**2)}/{grid**2} occupied cells", width="stretch")
    st.caption(f"Coverage C is the smaller occupancy fraction: {min(values):.1%}.")


def candidate_reason(detail, pair, config):
    if detail["relaxation_used"]:
        return "Eligible under the conditional rank-1 threshold."
    if detail["eligible"]:
        return "Eligible under the standard AVGR thresholds."
    if detail["similarity_drop"] > config.max_similarity_drop + 1e-12:
        return "Rejected by the cosine similarity-gap gate."
    if detail["inliers"] < config.min_inliers or detail["inlier_ratio"] < config.min_ratio:
        reason = pair["geometry_reason"].capitalize()
        return f"Rejected by the inlier requirements. Normal GV: {reason}."
    return "Rejected by AVGR eligibility."


def avgr_page():
    source_label("Explanation", "The four components below describe the algorithm. Run AVGR to see measured evidence.")
    st.markdown("""
**A — Visual-Geometric Re-ranking** combines the visual prior, normalized inlier count, inlier ratio, and coverage.

**B — Spatial Inlier Coverage** measures how widely inliers are distributed across both images.

**C — Adaptive Verification Threshold** rejects visually distant candidates and can relax the minimum inlier count for a strong rank-1 candidate.

**D — Adaptive Top-K Search** verifies progressively and stops when the current winner clears the quality gates and beats every unseen candidate's optimistic score.
""")
    try:
        config = frozen_config()
    except (OSError, ValueError, KeyError, TypeError) as error:
        st.info(f"The frozen development configuration is unavailable. {error}")
        return

    wa, wn, wr, wc = config.ab_weights
    with st.expander("Frozen scoring and thresholds", expanded=True):
        st.markdown(
            f"**Score** · {wa:g}V + {wn:g}N + {wr:g}R + {wc:g}C. "
            f"V decays exponentially with similarity gap (temperature {config.temperature:g}). "
            f"N caps the inlier count at {config.inlier_cap}; R is the inlier ratio."
        )
        st.dataframe([
            {"Gate": "Standard", "Min. inliers": config.min_inliers, "Min. inlier ratio": f"{config.min_ratio:.0%}",
             "Other requirements": f"Cosine gap ≤ {config.max_similarity_drop:g}"},
            {"Gate": "Conditional rank 1", "Min. inliers": config.relaxed_min_inliers,
             "Min. inlier ratio": f"{config.relaxed_min_ratio:.0%}",
             "Other requirements": f"Similarity ≥ {config.relaxed_min_similarity:g}, margin ≥ {config.relaxed_min_margin:g}, "
                                   f"coverage ≥ {config.relaxed_min_coverage:.1%}"},
            {"Gate": "Early stop", "Min. inliers": config.early_min_inliers,
             "Min. inlier ratio": f"{config.early_min_ratio:.0%}",
             "Other requirements": f"Coverage ≥ {config.early_min_coverage:.1%} and a strict lead over the unseen bound"},
        ], hide_index=True, width="stretch")
        st.caption("Frozen search checkpoints: " + " → ".join(map(str, config.stages)))

    result = st.session_state.get("live_result")
    if not result or result["mode"] != "avgr":
        st.info("Select AVGR on the Live Demo page to inspect a live scoring and search trace.")
        return
    config = result["config"]
    details = result["details"]
    shortlisted = result["candidates"][:VERIFY_K]
    source_label("Live inference", f"{result['query_label']} · {METHOD_LABELS[result['method']]}")
    st.subheader("Score components")
    st.dataframe([
        {"Rank": row["rank"], "Reference": row["database_frame_index"],
         "Cosine": round(row["similarity"], 4), "V": round(row["visual_score"], 4),
         "N": round(min(row["inliers"] / config.inlier_cap, 1), 4),
         "R": round(row["inlier_ratio"], 4), "C": round(row["coverage"], 4),
         "Score": round(row["score"], 4),
         "Decision": candidate_reason(row, result["observed"][row["evidence_id"]], config)}
        for row in details
    ], hide_index=True, width="stretch")

    st.subheader("D — Adaptive Top-K Search")
    stages = []
    for checkpoint in config.stages:
        verified = min(checkpoint, len(shortlisted))
        if verified > len(details):
            break
        leader = max(
            (row for row in details[:verified] if row["eligible"]),
            key=lambda row: (row["score"], -row["rank"]), default=None,
        )
        best = shortlisted[0]["similarity"]
        bounds = [
            config.ab_weights[0] * exp(-(best - item["similarity"]) / config.temperature) + sum(config.ab_weights[1:])
            for item in shortlisted[verified:]
        ]
        final = verified == len(details)
        stages.append({
            "Candidates verified": verified, "Eligible leader rank": leader["rank"] if leader else None,
            "Leader score": round(leader["score"], 4) if leader else None,
            "Largest unseen bound": round(max(bounds), 4) if bounds else None,
            "Action": ("Stopped early" if result["stopped"] else "Finished") if final else "Continue",
        })
        if final:
            break
    st.dataframe(stages, hide_index=True, width="stretch")
    remaining = len(shortlisted) - len(details)
    st.caption(f"Examined {len(details)} of {len(shortlisted)} shortlisted candidates. {remaining} skipped.")


@st.cache_data(show_spinner=False)
def read_saved_table(path, revision):
    return pd.read_csv(path)


def system_metrics(split, source, baseline, development, comparison):
    rows = {}
    for method, label in METHOD_LABELS.items():
        for mode, suffix in (("retrieval", ""), ("gv", " + GV"), ("avgr", " + AVGR")):
            saved = None
            if split == "test" and comparison:
                saved = comparison["systems"][f"{method}_{mode}"][source]
            elif split == "development" and mode != "retrieval" and development:
                saved = development["results"][method]["baseline" if mode == "gv" else "ABCE"]
            elif mode != "avgr" and baseline:
                saved = baseline["results"][split][f"{method}_{'verified' if mode == 'gv' else 'retrieval'}"]
            if saved is not None:
                rows[label + suffix] = {
                    "Accuracy": saved.get("accuracy", saved.get("localization_accuracy")),
                    "Precision": saved.get("accepted_match_precision"),
                    "False accepts": saved.get("false_accepts"),
                    "Rejections": saved.get("rejections", saved.get("rejected")),
                    "Mean (ms)": saved.get("mean_runtime_ms") if isinstance(saved.get("mean_runtime_ms"), (float, int))
                    else saved.get("mean_estimated_runtime_ms", saved.get("mean_runtime_ms", {}).get("total_ms")
                                   if isinstance(saved.get("mean_runtime_ms"), dict) else None),
                    "P95 (ms)": saved.get("p95_runtime_ms"),
                    "Verified / query": saved.get("mean_candidates_verified"),
                }
    return rows


def optional_summary(folder):
    path = DATA / folder / "summary.json"
    return read_saved(path) if path.is_file() else None


def results_page():
    source_label("Cached results", "Reads saved experiments. Opening this page does not run a model or recompute metrics.")
    split = st.radio("Route split", ("development", "test"), format_func=str.title, horizontal=True)
    source = "cached"
    if split == "test":
        source = st.radio(
            "Benchmark source", ("cached", "live"),
            format_func={"cached": "Cached replay", "live": "Recorded live benchmark"}.get,
            horizontal=True,
        )
    try:
        baseline = optional_summary("evaluation")
        development = optional_summary("avgr_development") if split == "development" else None
        comparison = optional_summary("comparative_test") if split == "test" else None
        if split == "test" and not comparison:
            st.info("The comparative test report is unavailable. Saved retrieval and GV baselines are shown if present.")
            if source == "live":
                return
        rows = system_metrics(split, source, baseline, development, comparison)
    except (OSError, ValueError, KeyError, TypeError) as error:
        st.error(f"A saved results file could not be read. {error}")
        return
    if not rows:
        st.info("No saved results are available for this view.")
        return
    st.subheader("System comparison")
    frame = pd.DataFrame.from_dict(rows, orient="index").rename_axis("System").reset_index()
    st.dataframe(frame, hide_index=True, width="stretch", column_config={
        "Accuracy": st.column_config.NumberColumn(format="percent"),
        "Precision": st.column_config.NumberColumn(format="percent"),
        "Mean (ms)": st.column_config.NumberColumn(format="%.1f"),
        "P95 (ms)": st.column_config.NumberColumn(format="%.1f"),
    })
    if split == "test" and comparison:
        agreement = [
            {"System": METHOD_LABELS[method] + suffix,
             "Decision agreement": comparison["systems"][f"{method}_{mode}"]["agreement"]["decision_agreement"]}
            for method in METHOD_LABELS for mode, suffix in (("retrieval", ""), ("gv", " + GV"), ("avgr", " + AVGR"))
        ]
        st.dataframe(agreement, hide_index=True, width="stretch", column_config={
            "Decision agreement": st.column_config.NumberColumn(format="percent")
        })

    ablations = development["results"] if development else comparison["cached_ablations"] if comparison else None
    if ablations:
        st.subheader("Cumulative ablations")
        series = [
            {"Ablation": public_name, "Descriptor": METHOD_LABELS[method],
             "Accuracy": values[internal_name]["accuracy"],
             "Mean verified": values[internal_name]["mean_candidates_verified"]}
            for internal_name, public_name in PUBLIC_ABLATIONS.items()
            for method, values in ablations.items()
        ]
        ablation_frame = pd.DataFrame(series)
        accuracy = ablation_frame.pivot(index="Ablation", columns="Descriptor", values="Accuracy")
        st.bar_chart(accuracy.reindex(list(PUBLIC_ABLATIONS.values())), x_label="Ablation", y_label="Accuracy")
        st.dataframe(ablation_frame, hide_index=True, width="stretch", column_config={
            "Accuracy": st.column_config.NumberColumn(format="percent")
        })

    plot = (DATA / "comparative_test" / "test_comparison.png" if split == "test" and comparison
            else DATA / "evaluation" / f"{split}_comparison.png")
    if plot.is_file():
        with st.expander("Saved comparison figure"):
            st.image(str(plot), width="stretch")

    table_path = (DATA / "comparative_test" / "comparison_per_query.csv" if split == "test" and comparison
                  else DATA / "avgr_development" / "per_query.csv" if development
                  else DATA / "evaluation" / "per_query.csv")
    if table_path.is_file():
        with st.expander("Per-query records"):
            try:
                table = read_saved_table(table_path, table_path.stat().st_mtime_ns)
                if "split" in table:
                    table = table[table["split"] == split]
                if "source" in table:
                    table = table[table["source"] == source]
                table = table.replace({"ABCE": "ABCD", "E": "D"})
                st.dataframe(table, hide_index=True, width="stretch")
            except (OSError, ValueError, KeyError) as error:
                st.warning(f"The saved query table could not be read. {error}")


def theory_page():
    source_label("Explanation", "Conceptual material for interpreting the demo.")
    st.markdown("""
### Global image retrieval

**SALAD** aggregates DINOv2 patch features using an optimal-transport assignment. The resulting global descriptor helps retrieve visually similar places across lighting and appearance changes.

**NetVLAD** aggregates convolutional features by accumulating their residuals relative to learned visual clusters. The pretrained VGG16–Pitts30K checkpoint provides a classical learned retrieval baseline. Whitening and L2 normalization prepare its descriptors for cosine ranking.

### Fundamental-matrix verification

SuperPoint detects local keypoints and computes descriptors. LightGlue proposes correspondences. A fundamental matrix models the epipolar constraint between two uncalibrated views. RANSAC samples correspondence subsets and evaluates their support under a pixel error threshold. The inlier count, ratio, and spatial distribution help interpret whether the match is plausible.

### AVGR

- **A — Visual-Geometric Re-ranking** combines retrieval similarity and geometric evidence.
- **B — Spatial Inlier Coverage** favors support across both image planes.
- **C — Adaptive Verification Threshold** uses visual and spatial evidence to qualify the top-ranked candidate for a lower inlier-count threshold.
- **D — Adaptive Top-K Search** spends local-matching work only while an unseen candidate could beat the current winner.

### Course connections

The demo connects nearest-neighbor search in descriptor space, feature correspondence, robust estimation, and epipolar geometry. Route-blocked evaluation reduces the influence of neighboring frames on the development/test comparison. Accuracy and acceptance metrics measure different outcomes when the system can abstain.

### Limitations

Repeated façades, large viewpoint changes, moving objects, and poor texture can undermine retrieval or geometry. A fundamental matrix can be difficult to estimate with limited parallax or nearly planar scenes. GPS ground truth marks proximity rather than photographic overlap. The demo identifies a reference frame along a prepared route and does not estimate a metric pose or reconstruct the scene.
""")


with st.sidebar:
    st.title("Creative-2")
    st.caption("UQ St Lucia · Visual localization")
    page = st.radio("Navigation", tuple(PAGES), label_visibility="collapsed")
    st.divider()
    st.caption("Live inference uses prepared indexes and cached model weights. GPS labels describe evaluation outcomes.")

st.markdown(
    f'<section class="demo-hero"><small>ST LUCIA VISUAL LOCALIZATION</small>'
    f'<h1>{page}</h1><p>{PAGES[page]}</p></section>',
    unsafe_allow_html=True,
)
{
    "Live Demo": live_page,
    "Geometric Verification": geometry_page,
    "AVGR": avgr_page,
    "Results": results_page,
    "Theory": theory_page,
}[page]()
