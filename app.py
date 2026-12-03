"""Creative-2 interactive visual localization demo."""

import csv
import gzip
import json
from collections import defaultdict
from math import exp
from random import shuffle
from zipfile import BadZipFile

import pandas as pd
from PIL import Image, ImageDraw, ImageOps
import streamlit as st

from src.salad_localization.avgr import grid_occupancy
from src.salad_localization.demo_live import (
    DATA, METHOD_LABELS, MODE_LABELS, PREPARED, PRESETS, cached_case, frozen_config,
    live_query, manifest, read_saved,
)
from src.salad_localization.demo_maps import (
    ST_LUCIA, available_maps, change_map_status, import_map, trashed_maps,
)
from src.salad_localization.evaluation import VERIFY_K
from src.salad_localization.verification.ransac import RansacConfig


st.set_page_config(page_title="Robust Visual Localization", layout="wide")
st.html("""
<style>
:root {
    --night-ink: #081521;
    --night-mint: #a4e8ef;
    --night-rose: #eb9cca;
    --night-lines: #49677e;
    --night-light: radial-gradient(ellipse at 92% 100%, #1c5d68 0, transparent 58%),
                   radial-gradient(ellipse at 71% -15%, #433051 0, transparent 57%),
                   linear-gradient(115deg, #0a1727 15%, #12283c 70%, #183748);
    --night-rain: repeating-linear-gradient(112deg, transparent 0 13px,
                    #8ec2d715 14px, transparent 15px 31px);
}
[data-testid="stMainBlockContainer"] { max-width: 1320px; padding-top: 2rem; }
.demo-hero, .demo-brand {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    color: #f4f8ff;
    border: 1px solid #67c8db45;
    background: var(--night-light);
}
.demo-hero::before, .demo-brand::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    background: var(--night-rain);
    mask-image: linear-gradient(to right, transparent 24%, #000 88%);
    pointer-events: none;
}
.demo-hero::after, .demo-brand::after {
    content: "";
    position: absolute;
    z-index: -1;
    right: 0;
    bottom: 0;
    width: 58%;
    height: 70%;
    pointer-events: none;
    background: repeating-linear-gradient(90deg, transparent 0 15px, #9ee9ec19 16px 18px, transparent 19px 22px),
                linear-gradient(0deg, #071221e8, #10283c6b);
    clip-path: polygon(0 100%, 0 87%, 9% 87%, 9% 77%, 17% 77%, 17% 89%,
                25% 89%, 25% 67%, 33% 67%, 33% 80%, 39% 80%, 39% 54%,
                48% 54%, 48% 74%, 56% 74%, 56% 42%, 65% 42%, 65% 62%,
                72% 62%, 72% 28%, 80% 28%, 80% 50%, 87% 50%, 87% 12%,
                92% 12%, 92% 39%, 100% 39%, 100% 100%);
}
.demo-hero {
    border-radius: 16px;
    padding: clamp(1.1rem, 4vw, 2.2rem);
    margin-bottom: 1.4rem;
}
.demo-hero h1 {
    margin: .15rem 0 .4rem; padding: 0;
    color: #f4f8ff; font-size: clamp(1.65rem, 4vw, 2.65rem);
    letter-spacing: -.035em;
}
.demo-hero p { margin: 0; max-width: 53rem; color: #d6e7f3; }
.demo-hero small, .demo-brand p {
    font-family: "Cascadia Code", "Consolas", monospace;
    color: var(--night-mint);
    letter-spacing: .1em;
    text-transform: uppercase;
}
.demo-hero small::before, .demo-brand p::before {
    content: "";
    display: inline-block;
    width: .95em; height: 2px;
    margin-right: .7em;
    vertical-align: middle;
    background: var(--night-rose);
    box-shadow: 0 0 8px #e282be65;
}
section[data-testid="stSidebar"] {
    background: radial-gradient(ellipse at top right, #243449, transparent 56%),
                linear-gradient(180deg, #101f31, var(--night-ink));
    border-right: 1px solid #314e62;
    color: #dceafa;
}
section[data-testid="stSidebar"] [data-testid="stCaptionContainer"] p { color: #b6cadd; }
section[data-testid="stSidebar"] button { color: #dceafa; }
section[data-testid="stSidebar"] hr { border-color: #526b7f; }
.demo-brand { border-radius: 12px; padding: 1rem .9rem; }
.demo-brand h1 {
    margin: 0 0 .7rem; padding: 0;
    font-family: "Bahnschrift", "Segoe UI", sans-serif;
    font-size: clamp(1rem, 1.5vw, 1.4rem);
    font-weight: 650; line-height: 1.25;
    color: #f4f8ff;
}
.demo-brand p { margin: 0; font-size: .69rem; }
.st-key-site_navigation label {
    border: 1px solid transparent;
    border-radius: 7px;
    padding: .16rem .4rem;
}
.st-key-site_navigation label p {
    font-family: "Bahnschrift", "Segoe UI", sans-serif;
    font-weight: 550; letter-spacing: .025em;
    color: #dceafa;
}
.st-key-site_navigation label:hover,
.st-key-site_navigation label:focus-within { border-color: var(--night-lines); background: #1c354b; }
.st-key-site_navigation label:has(input:checked) {
    border-color: #68c9d970;
    background: linear-gradient(90deg, #174653, #1a2c45);
}
.st-key-site_navigation label:has(input:checked) p { color: #e2fbff; }
/* Rain, neon signage, and a lit skyline shared by both title panels. */
:root {
    --night-mint: #91f6fb;
    --night-rose: #ff85cd;
    --night-lines: #6388af;
    --night-light:
        radial-gradient(ellipse at 90% 99%, #197c91 0, transparent 59%),
        radial-gradient(ellipse at 75% 2%, #7e286c 0, transparent 55%),
        linear-gradient(112deg, #080f22 20%, #132846 70%, #19495f);
    --night-rain:
        repeating-linear-gradient(112deg, transparent 0 12px, #a0eafe34 13px, transparent 14px 28px),
        repeating-linear-gradient(112deg, transparent 0 37px, #e6b9ff2e 38px, transparent 39px 53px);
}
.demo-hero, .demo-brand {
    border-color: #83d9f269;
    box-shadow: inset 0 1px 0 #b4edff47, inset 0 -1px 0 #d360bf7a;
}
.demo-hero::before, .demo-brand::before {
    background: var(--night-rain),
        linear-gradient(90deg, transparent 45%, #f369b34d 61%, transparent 78%) bottom / 100% 2px no-repeat,
        linear-gradient(90deg, transparent 56%, #8afbff8c 83%, transparent 97%) bottom 6px center / 100% 1px no-repeat;
    mask-image: linear-gradient(to right, transparent 18%, #000 76%);
}
.demo-hero::after, .demo-brand::after {
    width: 61%;
    height: 75%;
    background:
        linear-gradient(0deg, #09213d99 0, transparent 17%),
        repeating-linear-gradient(90deg, #091328 0 3px, transparent 3px 5px, #091328 5px 9px),
        repeating-linear-gradient(0deg, transparent 0 2px, #0b1830 2px 7px),
        linear-gradient(100deg, #1e596c 0%, #61e8ef 29%, #29263d 37%, #ec77c6 61%,
                        #45436a 72%, #71e9ff 87%, #d575c7 100%);
    filter: drop-shadow(0 -3px 8px #8bdfff5c);
}
.demo-hero h1 {
    font-size: clamp(1.9rem, 4.2vw, 2.95rem);
    text-shadow: 0 0 23px #7de9ff38;
}
.demo-hero small, .demo-brand p {
    letter-spacing: .15em;
    text-shadow: 0 0 10px #5ce9f79c;
}
.demo-hero small::before, .demo-brand p::before {
    box-shadow: 0 0 12px #ff69bfbf;
}
section[data-testid="stSidebar"] {
    background:
        radial-gradient(ellipse at 110% 1%, #492759, transparent 50%),
        radial-gradient(ellipse at 116% 82%, #13546c, transparent 51%),
        linear-gradient(180deg, #101a31, #080f20);
    border-right-color: #52708b;
}
section[data-testid="stSidebar"] [data-testid="stCaptionContainer"] p {
    color: #bcd3e8;
}
.demo-brand h1 { text-shadow: 0 0 13px #93efff53; }
.st-key-site_navigation label {
    min-width: 10rem;
    padding-inline: .55rem;
}
.st-key-site_navigation label:hover,
.st-key-site_navigation label:focus-within { background: #272b49; }
.st-key-site_navigation label:has(input:checked) {
    border-color: #79e4f1aa;
    background: linear-gradient(94deg, #1d526a, #393050);
    box-shadow: inset 2px 0 #8cf1fa, 0 0 12px #59cde938;
}
.st-key-site_navigation label:has(input:checked) p {
    text-shadow: 0 0 10px #9ef5fd75;
}
@media (max-width: 640px) {
    .demo-hero::after { width: 54%; opacity: .58; }
}
[data-testid="stMetricValue"] { font-size: clamp(1.15rem, 3vw, 1.75rem); }
</style>
""")


PAGES = {
    "About": "What the demo does, where it can help, and how to use each page.",
    "Localization Challenge": "Find the matching street photo and reveal the saved evidence.",
    "Maps": "Build a named reference map from your own route photos.",
    "Live Demo": "Localize a query image against the selected map.",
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
                st.image(str(result.get("reference_root", PREPARED) / item["image"]), width="stretch")
                st.caption(
                    f"Rank {item['rank']} · Frame {item['database_frame_index']} · "
                    f"Cosine {item['similarity']:.4f}"
                )


def about_page():
    st.link_button("体验 Wanderer Lost Street · Play the 3D story", "https://yudianke.github.io/SALAD_Localization_Demo/", type="primary")
    st.caption("A bilingual interactive road story. Opens the online game; no Python or GPU needed to play.")
    st.html("""
    <style>
      .about-panel {
        padding: clamp(1.1rem, 3vw, 2rem);
        border: 1px solid #24485d;
        border-radius: 16px;
        background: linear-gradient(120deg, #0d2032, #142b3e);
        color: #eaf3fa;
        margin-bottom: 1.1rem;
      }
      .about-panel h2 { color: #f4f9fd; margin: 0 0 .5rem; padding: 0; }
      .about-panel p { color: #c7dce9; max-width: 68ch; margin: 0; }
      .about-flow { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
                    gap: .65rem; margin-top: 1rem; }
      .about-flow div { border: 1px solid #356078; border-radius: 9px; padding: .65rem .8rem; }
      .about-flow strong { display: block; color: #95e0e7; }
      .about-flow span { color: #d4e5ef; font-size: .9rem; }
    </style>
    <section class="about-panel" aria-label="How visual localization works">
      <h2>Find a place from a photo</h2>
      <p>Take a street photo and ask which stretch of a known route it looks like.
      The demo compares the photo with reference images from St Lucia and can
      check whether details such as windows and signs line up between the two views.</p>
      <div class="about-flow">
        <div><strong>1 · Choose a photo</strong><span>Start with a prepared example or your own image.</span></div>
        <div><strong>2 · Find similar views</strong><span>Rank reference photos by visual similarity.</span></div>
        <div><strong>3 · Check the match</strong><span>Use shared details to accept a match or abstain.</span></div>
      </div>
    </section>
    """)
    st.button(
        "Open Live Demo", type="primary",
        on_click=lambda: st.session_state.update(site_navigation="Live Demo"),
    )
    st.button(
        "Try the Localization Challenge",
        on_click=lambda: st.session_state.update(site_navigation="Localization Challenge"),
    )
    st.subheader("Where this can help")
    st.write(
        "A delivery robot could recognize a street it has already mapped. A mapping team could find "
        "where a new image overlaps an existing survey. A navigation system could use a recognized place "
        "to recover its bearings when GPS is unreliable."
    )
    st.caption(
        "This demo searches one prepared reference route. It returns a reference frame, "
        "and uses GPS only to evaluate matches."
    )

    st.subheader("Step-by-step guide")
    guide = st.selectbox(
        "Choose a page to learn about",
        ("Maps", "Live Demo", "Geometric Verification", "AVGR", "Results", "Theory"),
        index=1,
        key="about_guide",
    )
    if guide == "Maps":
        st.markdown("""
**What it does:** Creates a separate reference collection for a route you photograph.

1. Take several reference photos along the new route and put them in a ZIP. Use different filenames for different photos.
2. Open **Maps**, enter a **Map name**, and choose the **Reference photo ZIP**. Optionally upload a CSV with `filename,latitude,longitude` to display the coordinates of a selected reference.
3. Click **Build map indexes**. Once both descriptors are ready, open **Live Demo** and choose your named map from **Map**.
4. Upload a different photo from the same area and click **Localize image**. The system only searches the selected map. Select **St Lucia** to use the built-in examples again.
5. To remove an imported map, open **Remove or restore an imported map**, choose the map, confirm, and click **Move to Trash**. Choose **Restore map** to make it available again.
""")
        st.code("filename,latitude,longitude\nentrance.jpg,-27.49750,153.01320", language="text")
    elif guide == "Live Demo":
        st.markdown("""
**What it does:** Finds reference photos that resemble your query.

1. Open **Live Demo** and select **St Lucia** under **Map**. Under **Query source**, choose **Preset case study**, then select **Frame 0**. For another example, choose **Prepared dataset**. Use **Upload** for a JPEG, PNG, or WebP.
2. Under **Descriptor**, start with **SALAD**. Try **NetVLAD** on the same frame to compare the rankings.
3. Under **Pipeline**, choose **Retrieval only** for a first pass. Choose **Geometric verification** or **AVGR** to check local details. **Top-K displayed** controls how many ranked photos you see.
4. Click **Localize image**. Compare the query with the selected reference, then read the rank, similarity score, and runtime. A high similarity score means the photos look alike. The geometry modes can return **No match**.
""")
        cards = (
            (PREPARED / "query" / "frame_000000.jpg", "Step 1 · Prepared query, frame 0",
             "Street-level photo used as the first preset query."),
            (DATA / "retrieval" / "salad_results.png", "Step 4 · Saved SALAD example of ranked reference photos",
             "Saved retrieval gallery showing a query and ranked reference views with cosine scores."),
        )
        for column, (path, caption, alt) in zip(st.columns(2), cards, strict=True):
            with column:
                about_image(path, caption, alt)

    elif guide == "Geometric Verification":
        st.markdown("""
**What it does:** Shows the visual evidence for accepting or rejecting a candidate.

1. Run **Geometric verification** or **AVGR** in Live Demo, then choose **Latest live run** here. To skip inference, choose **Cached preset**, then pick a preset frame and descriptor.
2. Select an **Examined candidate**. The query appears on the left and the database photo on the right. Green lines connect points that agree with the estimated geometry. Turn on **Show outliers** to see the rejected correspondences in red.
3. Read **Normal verification decision** and, for a live AVGR run, **AVGR decision**. Use the coverage grids to see whether the supporting points are spread across both views or clustered in one corner.
""")
        about_image(
            DATA / "verification" / "rank_01_verification.png",
            "Step 2 · Saved verification example with inliers and outliers",
            "Two street views linked by green inlier lines and red outlier lines.",
        )
    elif guide == "AVGR":
        st.markdown("""
**What it does:** Explains how the system weighs visual similarity, geometric support, and the cost of checking more candidates.

1. In **Live Demo**, set **Pipeline** to **AVGR** and click **Localize image**. Open **AVGR** from the sidebar.
2. Open **Frozen scoring and thresholds**. The score table shows **V** for visual similarity, **N** for the number of supporting matches, **R** for their fraction, and **C** for how widely they are spread.
3. Read **D — Adaptive Top-K Search**. The rows show the checkpoints actually reached. Compare the leader's score with the largest possible score among unexamined candidates. A **Stopped early** row means the search skipped the remaining work.
""")
        st.html("""
        <section class="about-panel" aria-label="Illustrative AVGR search">
          <h2>How the adaptive search progresses</h2>
          <div class="about-flow">
            <div><strong>Check 1</strong><span>Inspect the first candidate.</span></div>
            <div><strong>Check up to 3</strong><span>Continue if an unseen candidate could still win.</span></div>
            <div><strong>Check up to 5</strong><span>Finish the shortlist if the decision remains open.</span></div>
          </div>
        </section>
        """)
        st.caption("Illustration of the default search checkpoints. Your live trace can stop earlier.")

    elif guide == "Results":
        st.markdown("""
**What it does:** Compares saved experiments for SALAD and NetVLAD, each with retrieval alone, geometric verification, or AVGR.

1. Open **Results** and choose **Development** or **Test**. Development was used to choose the settings. Test is the held-out comparison.
2. For Test, choose **Cached replay** for the saved-evidence analysis or **Recorded live benchmark** for previously measured live timings. Opening this page does not run a model.
3. Compare **Accuracy**, **Precision**, **Rejections**, and **Mean / P95 runtime**. Accuracy counts all queries. Precision considers only accepted matches. P95 shows a latency that about 95% of queries met or beat.
4. Expand **Saved comparison figure** or **Per-query records**. Use **Cumulative ablations** to see what changes as AVGR components are added.
""")
        about_image(
            DATA / "comparative_test" / "test_comparison.png",
            "Step 4 · Saved comparison figure from the held-out test",
            "Comparison plots for accuracy, acceptance, runtime, and decision agreement across the six systems.",
        )
    else:
        st.markdown("""
**What it does:** Explains the methods and the limits of the demo.

1. Open **Theory** and start with **Global image retrieval** to see how SALAD and NetVLAD compare entire photos.
2. Read **Fundamental-matrix verification** to understand why matching local details is useful. Return to **Geometric Verification** to see those details on an example.
3. Read **AVGR**, **Course connections**, and **Limitations** to see how the pieces fit together and why repeating buildings, moving objects, and viewpoints can lead to ambiguous results.
""")


def about_image(path, caption, alt):
    if path.is_file():
        st.image(str(path), caption=caption, alt=alt, width="stretch")
    else:
        st.caption(f"{caption} · Image unavailable in this checkout.")



LABELS = ("A", "B", "C")


@st.cache_data(show_spinner=False)
def load_challenges(data_dir, candidate_revision, evidence_revision):
    prepared = data_dir / "prepared"
    evaluation = data_dir / "evaluation"
    shortlists = defaultdict(list)
    with (evaluation / "per_candidate.csv").open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            if row["method"] == "salad" and int(row["rank"]) <= 3:
                shortlists[int(row["query_frame_index"])].append(row)

    rounds = {}
    for query_id, rows in shortlists.items():
        if sorted(int(row["rank"]) for row in rows) != [1, 2, 3]:
            continue
        gps_matches = [row for row in rows if row["gps_match"] == "True"]
        verified = [row for row in rows if row["geometry_accepted"] == "True"]
        if len(gps_matches) != 1 or gps_matches != verified:
            continue
        query = prepared / rows[0]["query_image"]
        references = [prepared / row["database_image"] for row in rows]
        if not query.is_file() or len(set(references)) != 3:
            continue
        if not all(path.is_file() for path in references):
            continue
        rounds[query_id] = {"query": query, "candidates": rows}

    wanted = {row["evidence_id"] for round_ in rounds.values() for row in round_["candidates"]}
    evidence = {}
    with gzip.open(evaluation / "geometry_evidence.jsonl.gz", "rt", encoding="utf-8") as file:
        for line in file:
            pair = json.loads(line)
            if pair["evidence_id"] in wanted:
                evidence[pair["evidence_id"]] = pair
    rounds = {
        query_id: round_
        for query_id, round_ in rounds.items()
        if all(row["evidence_id"] in evidence for row in round_["candidates"])
    }
    return rounds, evidence


def start_round(query_ids):
    state = st.session_state
    deck = list(query_ids)
    shuffle(deck)
    if len(deck) > 1 and deck[-1] == state.get("challenge_query"):
        deck[-1], deck[0] = deck[0], deck[-1]
    state.challenge_deck = deck
    state.challenge_round = state.get("challenge_round", 0) + 1
    next_challenge()


def next_challenge():
    state = st.session_state
    state.challenge_query = state.challenge_deck.pop()
    order = list(range(len(LABELS)))
    shuffle(order)
    state.challenge_order = order
    state.challenge_guess = None


def match_view(query_path, reference_path, evidence):
    with Image.open(query_path) as photo:
        query = ImageOps.contain(photo.convert("RGB"), (560, 360))
    with Image.open(reference_path) as photo:
        reference = ImageOps.contain(photo.convert("RGB"), (560, 360))
    gap = 10
    offset = query.width + gap
    canvas = Image.new("RGB", (offset + reference.width, max(query.height, reference.height)), "#101b27")
    canvas.paste(query, (0, 0))
    canvas.paste(reference, (offset, 0))
    draw = ImageDraw.Draw(canvas, "RGBA")
    query_width, query_height = evidence["query_size_wh"]
    reference_width, reference_height = evidence["database_size_wh"]
    points = zip(evidence["query_xy"], evidence["database_xy"], evidence["inlier_mask"], strict=True)
    for (query_x, query_y), (reference_x, reference_y), inlier in points:
        if inlier:
            draw.line(
                (
                    query_x * query.width / query_width,
                    query_y * query.height / query_height,
                    offset + reference_x * reference.width / reference_width,
                    reference_y * reference.height / reference_height,
                ),
                fill=(95, 251, 166, 200),
                width=1,
            )
    return canvas


def show_evidence(data_dir, round_, candidates, evidence, guess, widget_suffix):
    answer = next(label for label, row in candidates.items() if row["gps_match"] == "True")
    top = next(label for label, row in candidates.items() if int(row["rank"]) == 1)
    if guess == answer:
        st.success(f"Correct. Candidate {answer} is the same place.")
    else:
        st.info(f"You chose {guess}. Candidate {answer} is the same place.")

    if top == answer:
        st.write(f"SALAD ranked {answer} first, and the local feature matches passed geometric verification.")
    else:
        st.write(
            f"SALAD ranked {top} first. Candidate {answer} had enough consistent local feature "
            "matches to pass geometric verification."
        )
    st.dataframe(
        [
            {
                "Candidate": label,
                "SALAD rank": int(row["rank"]),
                "Cosine similarity": round(float(row["similarity"]), 4),
                "RANSAC inliers": evidence[row["evidence_id"]]["inlier_count"],
                "Passed verification": row["geometry_accepted"] == "True",
                "GPS match (within 25 m)": row["gps_match"] == "True",
            }
            for label, row in candidates.items()
        ],
        hide_index=True,
        width="stretch",
    )
    inspected = st.radio(
        "Inspect matched points",
        LABELS,
        index=LABELS.index(answer),
        horizontal=True,
        key=f"inspect_{widget_suffix}",
    )
    row = candidates[inspected]
    pair = evidence[row["evidence_id"]]
    st.image(
        match_view(round_["query"], data_dir / "prepared" / row["database_image"], pair),
        caption=f"Query (left) and candidate {inspected} (right). Green lines connect RANSAC inliers.",
        width="stretch",
    )
    st.caption("Recorded St Lucia experiment. GPS proximity supplies the answer label.")


def localization_challenge_page():
    st.subheader("Which reference photo shows the same place?")
    st.write("Compare road markings, intersections, and building layouts.")
    data_dir = DATA
    evaluation = data_dir / "evaluation"
    try:
        rounds, evidence = load_challenges(
            data_dir,
            (evaluation / "per_candidate.csv").stat().st_mtime_ns,
            (evaluation / "geometry_evidence.jsonl.gz").stat().st_mtime_ns,
        )
    except (OSError, EOFError, KeyError, ValueError, csv.Error):
        st.error("The saved experiment files could not be read. Run this app from the St Lucia project folder.")
        return
    if not rounds:
        st.info("No playable rounds were found. Check for prepared photos and saved geometric evidence.")
        return

    state = st.session_state
    if "challenge_query" not in state:
        start_round(tuple(rounds))
    query_id = state.challenge_query
    round_ = rounds[query_id]
    suffix = f"{state.challenge_round}_{query_id}"
    number = len(rounds) - len(state.challenge_deck)
    st.caption(f"Challenge {number} of {len(rounds)}")
    st.image(str(round_["query"]), caption="Query photo", width=440)
    candidates = {
        label: round_["candidates"][index]
        for label, index in zip(LABELS, state.challenge_order, strict=True)
    }
    for column, (label, row) in zip(st.columns(3), candidates.items(), strict=True):
        column.image(
            str(data_dir / "prepared" / row["database_image"]),
            caption=f"Candidate {label}",
            width="stretch",
        )

    guess = state.challenge_guess
    if guess is None:
        with st.form(f"challenge_{suffix}"):
            choice = st.radio("Your choice", LABELS, index=None, horizontal=True, key=f"choice_{suffix}")
            if st.form_submit_button("Reveal the evidence", type="primary"):
                if choice is None:
                    st.info("Choose a candidate to see the evidence.")
                else:
                    state.challenge_guess = choice
                    st.rerun()
        return
    show_evidence(data_dir, round_, candidates, evidence, guess, suffix)
    st.button(
        "Open Live Demo",
        on_click=lambda: st.session_state.update(site_navigation="Live Demo"),
        key="challenge_open_live_demo",
    )
    if state.challenge_deck:
        st.button("Next challenge", on_click=next_challenge, type="primary")
    else:
        st.success(f"You completed all {len(rounds)} challenges.")
        st.button("Start a new round", on_click=start_round, args=(tuple(rounds),), type="primary")



def maps_page():
    source_label("Reference maps", "Import photos of places you already know, then search them from Live Demo.")
    maps = available_maps()
    st.dataframe(
        [{"Map": "St Lucia", "Reference photos": len(manifest()["database"]["frames"]), "Source": "Built in"}]
        + [{"Map": item["name"], "Reference photos": len(item["frames"]), "Source": "Imported"}
           for _, item in maps.values()],
        hide_index=True, width="stretch",
    )
    manage_maps(maps)
    st.subheader("Create a map")
    st.write("Collect reference photos along the route and put them in a ZIP. Use unique filenames across all folders.")
    st.caption("JPEG, PNG or WebP · Up to 400 images · 20 MB per image · 200 MB total")
    with st.expander("Optional coordinate CSV"):
        st.write("Use the photo filename, including its extension. Coordinates are decimal degrees. You can include a subset of photos.")
        st.code("filename,latitude,longitude\nentrance.jpg,-27.49750,153.01320", language="text")
    with st.form("map_import"):
        name = st.text_input("Map name", max_chars=60)
        archive = st.file_uploader("Reference photo ZIP", type=["zip"])
        coordinates = st.file_uploader("Coordinate CSV (optional)", type=["csv"])
        submit = st.form_submit_button("Build map indexes", type="primary")
    if submit:
        if not name.strip() or archive is None:
            st.warning("Enter a map name and choose a reference photo ZIP.")
        else:
            try:
                with st.spinner("Importing photos and building SALAD and NetVLAD indexes…"):
                    map_id = import_map(name, archive.getvalue(), coordinates.getvalue() if coordinates else None)
                st.session_state["pending_map"] = map_id
                st.session_state["map_notice"] = f"{name.strip()} is ready. Open Live Demo to search it."
                st.rerun()
            except (OSError, RuntimeError, ValueError, BadZipFile, NotImplementedError) as error:
                st.error(f"Map could not be built. {error}")
    if "map_notice" in st.session_state:
        st.success(st.session_state.pop("map_notice"))
    st.button("Go to Live Demo", on_click=lambda: st.session_state.update(site_navigation="Live Demo"))



def manage_maps(active):
    trash = trashed_maps()
    with st.expander("Remove or restore an imported map"):
        st.caption("St Lucia is built in. Removing an imported map moves its photos, coordinates and indexes to Trash on this computer.")
        if active:
            remove = st.selectbox(
                "Map to remove", list(active), index=None, placeholder="Choose an imported map",
                format_func=lambda item: active[item][1]["name"],
            )
            if remove is not None:
                confirm = st.checkbox("Confirm moving this map to Trash", key=f"confirm_remove_{remove}")
                if st.button("Move to Trash", disabled=not confirm):
                    update_map_status(remove)
        else:
            st.caption("There are no active imported maps to remove.")
        if trash:
            restore = st.selectbox(
                "Map in Trash", list(trash), index=None, placeholder="Choose a map to restore",
                format_func=lambda item: trash[item][1]["name"],
            )
            if restore is not None and st.button("Restore map"):
                update_map_status(restore, restore=True)


def update_map_status(map_id, *, restore=False):
    try:
        name = change_map_status(map_id, restore=restore)
    except (OSError, ValueError) as error:
        st.error(f"Map could not be moved. {error}")
        return
    message = f"{name} restored." if restore else f"{name} moved to Trash."
    st.session_state["map_notice"] = message
    st.rerun()


def latest_live_result():
    result = st.session_state.get("live_result")
    if result is not None and not result.get("reference_root", PREPARED).is_dir():
        st.session_state.pop("live_result", None)
        return None
    return result


def live_page():
    source_label("Live inference", "Runs on CUDA when you select Localize image.")
    maps = available_maps()
    if "pending_map" in st.session_state:
        st.session_state["live_map"] = st.session_state.pop("pending_map")
    if st.session_state.get("live_map", ST_LUCIA) not in (ST_LUCIA, *maps):
        st.session_state["live_map"] = ST_LUCIA
    map_id = st.selectbox(
        "Map", (ST_LUCIA, *maps), key="live_map",
        format_func=lambda key: "St Lucia" if key == ST_LUCIA else maps[key][1]["name"],
    )
    custom = maps.get(map_id)
    query_frames = {}
    if custom is None:
        try:
            query_frames = {item["frame_index"]: item for item in manifest()["query"]["frames"]}
        except (OSError, KeyError, ValueError) as error:
            st.error(f"Prepared dataset is unavailable. {error}")
            return
        source = st.radio("Query source", ("Preset case study", "Prepared dataset", "Upload"), horizontal=True)
    else:
        source = "Upload"
        st.caption("Upload a query for this map. The prepared query examples belong to St Lucia.")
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
                        custom_map=custom,
                    )
            except (OSError, RuntimeError, ValueError, ImportError, KeyError) as error:
                st.error(f"Localization failed. {error}")

    result = latest_live_result()
    if result is None:
        return
    st.subheader("Latest live run")
    st.caption(f"Map: {result.get('map_name', 'St Lucia')}")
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
        match_column.image(str(result.get("reference_root", PREPARED) / winner["image"]), caption=f"Selected · rank {winner['rank']}", width="stretch")
        if "latitude" in winner:
            match_column.caption(f"Reference coordinates · {winner['latitude']:.6f}, {winner['longitude']:.6f}")
            with st.expander("Reference locations"):
                locations = [
                    {"Longitude": item["longitude"], "Latitude": item["latitude"],
                     "Type": "Selected reference" if item["frame_index"] == winner["database_frame_index"] else "Reference"}
                    for item in result["reference_frames"] if "latitude" in item
                ]
                st.scatter_chart(pd.DataFrame(locations), x="Longitude", y="Latitude", color="Type")
                st.caption("Coordinates belong to the reference photos. The query position is approximate.")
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
        result = latest_live_result()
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
    with Image.open(result.get("reference_root", PREPARED) / item["image"]) as source_image:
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

    result = latest_live_result()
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
    st.html("""
    <section class="demo-brand" aria-label="Site identity">
      <h1>Robust Visual Localization</h1>
      <p>Visual place recognition</p>
    </section>
    """)
    page = st.radio("Navigation", tuple(PAGES), key="site_navigation", label_visibility="collapsed")
    st.divider()
    st.caption("Live inference uses prepared indexes and cached model weights. GPS labels describe evaluation outcomes.")

st.markdown(
    f'<section class="demo-hero"><small>VISUAL LOCALIZATION</small>'
    f'<h1>{page}</h1><p>{PAGES[page]}</p></section>',
    unsafe_allow_html=True,
)
{
    "About": about_page,
    "Localization Challenge": localization_challenge_page,
    "Maps": maps_page,
    "Live Demo": live_page,
    "Geometric Verification": geometry_page,
    "AVGR": avgr_page,
    "Results": results_page,
    "Theory": theory_page,
}[page]()
