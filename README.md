# Robust Visual Localization

## Quick start

There are two complementary experiences:

- **[Play Wanderer Lost Street online](https://yudianke.github.io/SALAD_Localization_Demo/)** — the standalone 3D teaching story, with saved experiment snapshots. No installation or GPU is needed.
- **Run the complete project website locally** — `app.py` includes all original pages and the Localization Challenge. The About page links to the online game. The game's ending includes local setup instructions and a button to open your running website.

GitHub Pages hosts the game, not the Python website. The complete website runs on your computer; `127.0.0.1` is not a shareable public website address.

The game starts in **English**. Use **中文 / English** on its main menu to switch the entire game, including dialogue, lessons and experiment panels. The choice lasts for the current session; reloading starts in English again. Sound starts muted; enable it at the top right for music and effects.

### First-time setup (Windows)

Install Git and [uv](https://docs.astral.sh/uv/getting-started/installation/), then open PowerShell:

```powershell
git clone https://github.com/yudianke/SALAD_Localization_Demo.git
cd SALAD_Localization_Demo
uv python install 3.12
uv sync --locked --python 3.12 --extra netvlad --extra demo
```

The repository is public. Prepared photos and saved evaluation records are included in the repository. **Localization Challenge and saved Results do not run GPU inference**, although the current application still installs the project's Python dependencies. **Live Demo and map indexing additionally require a CUDA-compatible NVIDIA GPU, prepared descriptor indexes, and pretrained model caches.** Follow [Data, indexes, and model weights](README_TEAM.md#data-indexes-and-model-weights) for copying or preparing these assets; do not regenerate the saved evaluation reports just to browse the website.

### Start the website

From the repository root:

```powershell
.\Start-Website.ps1
```

The script checks Python, imports, prepared photos and saved reports; reports unavailable CUDA/model/index prerequisites; starts Streamlit on **[http://127.0.0.1:8501/](http://127.0.0.1:8501/)**; and opens your browser after the server is ready. Keep the terminal open. Press **Ctrl+C** to stop the website.

Useful options:

```powershell
.\Start-Website.ps1 -Check                 # Check without starting a server
.\Start-Website.ps1 -NoBrowser             # Start without opening a browser
.\Start-Website.ps1 -Port 8503             # Use another port if 8501 is occupied
```

If PowerShell blocks scripts, use the existing virtual environment directly:

```powershell
.\.venv\Scripts\python.exe scripts/start_website.py
```

A manual equivalent is `uv run --no-sync python -m streamlit run app.py --server.address=127.0.0.1 --server.port=8501`. `app_with_challenge.py` remains a small compatibility entry point for old commands; it runs the same `app.py`. Maintain website changes in `app.py` only.

If the browser says **connection refused**, start the script and use the URL it prints. If the port is occupied, the script does not stop the other process: choose another port or stop your previous server. For access from another device, see the [LAN instructions](README_TEAM.md#launch-and-share); the default launcher deliberately listens only on this computer.

### Run the game locally as a fallback

Install Node.js, then run `wanderer-game/Start-Game.ps1` and open **[http://127.0.0.1:4174/](http://127.0.0.1:4174/)**. See the [game guide](wanderer-game/README.md). For classroom presentation, start and check the local website before class; keep the online game link and its built-in recorded experiment viewer available as a second entry point.

### Integration checks

Run `.\.venv\Scripts\python.exe -m unittest discover -s website-tests -v` for website and launcher tests, and `npm test` inside `wanderer-game` for the game tests. Website tests use the bundled saved data; they do not run GPU inference.

This Python 3.12 project is structured for visual localization. DINOv2-SALAD retrieves candidate reference images, SuperPoint and LightGlue match local features, and RANSAC verifies matches geometrically. NetVLAD serves as the retrieval baseline. The Streamlit demo includes an About walkthrough, live localization, and saved evaluation results.

Use this folder as the working directory for uv commands.

| Path | Intended role |
| --- | --- |
| `src/salad_localization/retrieval/` | DINOv2-SALAD retrieval and NetVLAD baseline |
| `src/salad_localization/matching/` | SuperPoint feature extraction and LightGlue matching |
| `src/salad_localization/verification/` | RANSAC geometric verification |
| `src/salad_localization/evaluation.py` | Evaluation and baseline comparison |
| `app.py` | Canonical Streamlit entry point, including Localization Challenge |
| `app_with_challenge.py` | Compatibility wrapper for old launch commands |

## Website walkthrough

**About** is the starting page for Robust Visual Localization. It explains how a street photo can be matched to reference images from the St Lucia route, introduces practical uses in robotics and mapping, and provides a step-by-step guide to each page.

| Page | How to use it |
| --- | --- |
| **About** | Choose a walkthrough from **Choose a page to learn about**. Follow the numbered instructions and examples, then use **Open Live Demo** when ready. |
| **Localization Challenge** | Compare a query photo with three reference photos. Choose a candidate, click **Reveal the evidence** to see the SALAD rankings and RANSAC inliers, then click **Next challenge**. Included in `app.py` (and the compatibility entry point). |
| **Live Demo** | Choose **Preset case study → Frame 0**, another prepared frame, or an upload. Select SALAD or NetVLAD and a pipeline, then click **Localize image**. Inspect ranked photos, the selected reference, and runtime. |
| **Geometric Verification** | Choose **Latest live run** after a GV or AVGR run, or choose **Cached preset**. Select an examined rank, toggle outliers, and inspect the match lines, coverage grids, and decision. |
| **AVGR** | After a live AVGR run, open **Frozen scoring and thresholds**, then inspect V/N/R/C scores and the actual **D — Adaptive Top-K Search** checkpoints. |
| **Results** | Choose Development or Test. On Test, choose cached replay or recorded live benchmark. Compare six systems, cumulative ablations, saved figures, and per-query records. |
| **Theory** | Read how retrieval, feature matching, and geometric verification work, then review their limitations. |

**Saved examples** · [Ranked photos](data/retrieval/salad_results.png) · [Geometric evidence](data/verification/rank_01_verification.png) · [Test comparison](data/comparative_test/test_comparison.png)

### Import a custom map

1. In **Maps**, enter a name and upload a ZIP of reference photos (JPEG, PNG or WebP, with unique filenames). The import accepts up to 400 photos, 20 MB per photo and 200 MB total.
2. Optionally provide a UTF-8 CSV with `filename,latitude,longitude` in decimal degrees. The filename must match the corresponding photo in the ZIP.
3. Click **Build map indexes**. Both SALAD and NetVLAD indexes must finish before the map becomes available.
4. In **Live Demo**, select the map under **Map**, upload a separate query photo and click **Localize image**. If the matched reference has coordinates, the result shows its position. Select **St Lucia** to return to the original dataset and presets.

Custom maps are saved on the machine running Streamlit, under `%LOCALAPPDATA%/RobustVisualLocalization/maps`. Import uses the existing CUDA environment and model cache. Custom photos, coordinates and indexes stay outside the GitHub repository. The original St Lucia indexes and evaluation results remain separate.

### Remove or restore an imported map

In **Maps**, open **Remove or restore an imported map**. Select the map to remove, tick the confirmation checkbox, then click **Move to Trash**. The map leaves the Live Demo selector. Its photos, coordinates and indexes stay in local Trash. To bring it back, select it under **Map in Trash** and click **Restore map**. St Lucia is built in and cannot be removed.

## Step 2 · Dataset preparation

Run from the project root in PowerShell with uv available.

```powershell
uv sync --python 3.12
uv run --no-sync python .\prepare_dataset.py --output-dir .\data
```

The script requests only `webcam_video.avi` and `fGPS.txt` for database traversal
`180809_1545` and query traversal `100909_0845`, from a pinned revision of the
[UQ St Lucia dataset](https://huggingface.co/datasets/medwa126/UQStLuciaMultipleToD).
It caches the four files under `data/raw/` and reuses completed downloads.

Sampling targets 400 database images and 120 query images at evenly spaced
cumulative GPS distances. The script uses the zero-based GPS row index as the
video frame index, normalizes latitude to the southern hemisphere, and checks
the video frame count against the GPS row count before publishing results.

- `data/prepared/database/` and `data/prepared/query/` contain sampled JPEGs.
- `data/prepared/metadata.json` records provenance, frame indices, coordinates, and counts.
- `data/prepared/ground_truth.json` lists every sampled database frame within
  25 meters of each query (Haversine distance). Frame indices are scoped to
  their split. Unmatched queries have `has_match: false` and an empty `matches` list.

The script preserves any existing `prepared` directory. Use a fresh
`--output-dir` for a separate run.


## Step 3 · DINOv2-SALAD descriptors

Sync the Python 3.12 environment, then verify extraction on one prepared database
image in PowerShell.

```powershell
uv sync --python 3.12
$image = Get-ChildItem -LiteralPath .\data\prepared\database -Filter '*.jpg' -File | Select-Object -First 1
uv run --no-sync python .\src\salad_localization\retrieval\dinov2_salad.py "$($image.FullName)"
```

Extraction requires CUDA. On first use, Torch Hub downloads the official
[serizba/salad model](https://github.com/serizba/salad) and its DINOv2 backbone.
The CLI reports the GPU, PyTorch CUDA version, descriptor shape and L2 norm.
It expects an 8,448-element descriptor with a norm near 1.

`SaladExtractor.extract(path)` returns one descriptor.
`SaladExtractor(batch_size=4).extract_batch(paths)` returns one row per image
in input order. Both return float32 CPU tensors after GPU inference. The
preprocessing uses RGB images, a 322 × 322 bilinear resize and ImageNet
normalization, as in the official evaluation example.



## Step 4 · SALAD retrieval

Run from the project root with the prepared dataset and the Step 3 environment.

```powershell
uv run --no-sync python .\retrieve_salad.py index
$query = Get-ChildItem -LiteralPath .\data\prepared\query -Filter '*.jpg' -File | Select-Object -First 1
uv run --no-sync python .\retrieve_salad.py query "$($query.FullName)" --top-k 5
```

The index caches unit descriptors in `data/retrieval/salad_index.pt` alongside
prepared-relative paths and original database frame IDs. Indexing uses batches
of four. Rebuild the cache if database images change. Pass `--prepared` and
`--index` before the subcommand to use other locations.

The query command ranks by cosine similarity. Ties retain manifest order.
The PNG at `data/retrieval/salad_results.png` shows the query and ranked images
with their similarity scores. Prepared queries with GPS ground truth also show
GPS match labels. You can pass any local image as the query. Use `--output`
with a fresh path to save another visualization.



## Step 5 · Geometric verification

Use the existing Step 4 descriptor cache. Sync once to add the official
[LightGlue package](https://github.com/cvg/LightGlue), then verify a query.

```powershell
uv sync --python 3.12
$query = Get-ChildItem -LiteralPath .\data\prepared\query -Filter '*.jpg' -File | Select-Object -First 1
uv run --no-sync python .\verify_salad.py "$($query.FullName)" --top-k 5
```

The first run may download pretrained SuperPoint and LightGlue weights. The
script uses CUDA to match one candidate at a time. OpenCV estimates a fundamental
matrix with a 2-pixel threshold in original image coordinates and 0.999
confidence. Acceptance requires at least 30 inliers and an inlier ratio of 0.30.
Use `--max-keypoints`, `--ransac-threshold`, `--confidence`, `--min-inliers`,
`--min-inlier-ratio`, and `--max-iterations` to override defaults. The default
keypoint cap is 2048 per image.

`data/verification/report.json` records each candidate's SALAD rank, cosine
similarity, match and inlier counts, inlier ratio, decision, and optional GPS
label. The selected result is the first accepted candidate in SALAD order, or
null when all are rejected. GPS is consulted after selection. Per-candidate PNGs
show all correspondences and the RANSAC inlier/outlier classification. Use a
fresh `--output-dir` for another run.



## Step 6 · Pretrained NetVLAD baseline

Enable the NetVLAD extra, then build the separate descriptor index and query it
with or without geometric verification.

```powershell
uv sync --python 3.12 --extra netvlad
uv run --no-sync python .\retrieve_salad.py --method netvlad index
$query = Get-ChildItem -LiteralPath .\data\prepared\query -Filter '*.jpg' -File | Select-Object -First 1
uv run --no-sync python .\retrieve_salad.py --method netvlad query "$($query.FullName)" --top-k 5
uv run --no-sync python .\verify_salad.py --method netvlad "$($query.FullName)" --top-k 5
```

The [hloc NetVLAD extractor](https://github.com/cvg/Hierarchical-Localization/blob/master/hloc/extractors/netvlad.py)
uses the pretrained VGG16-NetVLAD-Pitts30K checkpoint, hloc image preprocessing,
checkpoint whitening and unit-normalized 4,096-dimensional descriptors. The
first extraction may download the checkpoint. Indexing requires CUDA and uses
batches of up to four images with matching dimensions. Override with
`index --batch-size N`.

Outputs default to `data/retrieval/netvlad_index.pt`,
`data/retrieval/netvlad_results.png`, and `data/verification_netvlad/`.
The verification directory contains the report and correspondence PNGs in the
Step 5 format, with `netvlad_rank` fields. NetVLAD uses the existing verification
thresholds and does not read GPS ground truth. Use a fresh `--output` or
`--output-dir` for another visualization.



## Step 7 · Batch baseline evaluation

Run from the project root with the existing CUDA environment, both descriptor
indexes, cached model weights, and the prepared dataset and raw GPS files.

```powershell
uv run --no-sync python -m src.salad_localization.evaluation
```

The evaluator checks each frame ID and coordinate against its raw GPS row,
checks the recorded frame counts, and reconstructs the 25-meter ground truth
to validate its IDs and distances. It partitions the ordered query traversal
into three contiguous blocks. The middle block is development and the outer
blocks are test, giving 40 and 80 queries for the 120-image manifest.

Both methods report raw Recall@1/5/10 on queries with at least one GPS match.
Retrieval-only selects rank 1. Geometric verification checks the original Top 5
and selects the highest-ranked accepted candidate using the existing thresholds.
GPS measures outcomes after ranking and verification. Accuracy, false acceptance
and rejection use all queries as the denominator. Accepted-match precision uses
only accepted queries. The summary also reports acceptance on unmatchable queries
and synchronized stage timing. Shared work is charged to each applicable pipeline
when reporting per-query runtimes.

`data/evaluation/` contains `per_query.csv`, `per_candidate.csv`, `summary.json`,
two split comparison plots, and `geometry_evidence.jsonl.gz`. The evidence joins
on `evidence_id` and stores original-pixel point pairs, image dimensions, and the
RANSAC inlier mask for each unique verified pair. Use a fresh `--output-dir` to
repeat the run.


## Step 8 · AVGR development replay

Use the Step 7 CSVs and compressed geometry evidence to replay the cumulative
baseline, A, AB, ABC, and ABCE ablations for SALAD and NetVLAD.

```powershell
uv run --no-sync python -m src.salad_localization.avgr
```

The replay consumes only development rows and their matching evidence. The
baseline is the existing verified Top 5. A ranks geometry-eligible candidates
by visual similarity, inlier count, and inlier ratio. AB adds the smaller of
the two 4 × 4 inlier-grid occupancy fractions. ABC adds the similarity-gap
gate and the conditional rank-1 relaxation. ABCE checks candidates in
1 → 3 → 5 stages and uses the unseen candidates' visual scores to bound what they
could achieve. Equal scores keep the original retrieval order.

Outputs are `data/avgr_development/per_query.csv`, `per_candidate.csv`,
`summary.json`, and `development_comparison.png`. Accuracy uses all development
queries and precision uses accepted queries. Runtime is estimated from cached
stage times for the candidates examined in each ablation.

Pass `--config .\path\to\overrides.json` to override any field under
`parameters` in the summary. For example, `{"temperature": 0.12, "stages": [1, 2, 5]}`
changes the visual temperature and the intermediate verification stage. Use a fresh
`--output-dir` for each run and `--evaluation-dir` for an alternate Step 7 cache.


## Step 9 · Comparative test evaluation

Freeze the AVGR parameters from the completed development run, then compare
the six systems on the held-out route blocks.

```powershell
uv run --no-sync python -m src.salad_localization.comparative_evaluation
```

The comparison requires the Step 7 evaluation files, both indexes and cached
model weights, plus `data/avgr_development/summary.json`. There are no parameter
overrides. The report records the frozen parameters and a SHA-256 digest of their
source summary.

The cached test replay reports baseline, A, AB, ABC, and ABCE for each method.
The live benchmark compares retrieval alone, full Top-5 geometry, and adaptive
AVGR. Live AVGR obtains geometric evidence only when its current stage needs it.
Full and adaptive verification each measure their own query and candidate work.
The reported live latency synchronizes CUDA and excludes setup, plotting, and
report writing. Cached latency uses the stored stage times. Decision agreement
means both runs select the same database frame ID or both reject.

`data/comparative_test/` contains query and candidate CSVs, a decision-agreement
CSV, the summary JSON, and two test comparison plots. Use a fresh
`--output-dir` to repeat the comparison.
