# Creative-2 team handover

## Website and game entry points

- Public game: https://yudianke.github.io/SALAD_Localization_Demo/
- Full local website: run `./Start-Website.ps1` from the repository root; opens http://127.0.0.1:8501/.
- `app.py` now includes the Localization Challenge and all original pages. `app_with_challenge.py` forwards to it for compatibility; edit `app.py` only.
- The website About page links to the game; the game ending explains local setup and links to the running website.
- The game works without Python. Challenge / saved results require the local Python environment but no live GPU inference. Real-time localization / map indexing require the prepared CUDA environment and model/index caches below.

## What we built

The demo localizes a street-level query by finding a reference image along a known route. It compares two global descriptors, tests whether local geometry improves the match, and measures how much verification work AVGR can skip. Course connections include nearest-neighbor search, feature matching, robust estimation, epipolar geometry, and evaluation on held-out data.

- **Dataset.** [UQ St Lucia Multiple Times of Day](https://huggingface.co/datasets/medwa126/UQStLuciaMultipleToD). The prepared snapshot has 400 database images from traversal `180809_1545` and 120 queries from `100909_0845`. Sampling is deterministic along cumulative GPS distance. The zero-based video frame index maps to the corresponding `fGPS.txt` row. Every sampled reference within 25 m is a valid evaluation match. GPS never selects or verifies a match.
- **DINOv2-SALAD.** The official pretrained ViT-B/14 model aggregates patch features with optimal transport. It uses 322 × 322 RGB inputs with ImageNet normalization and produces 8,448-dimensional unit descriptors.
- **NetVLAD.** hloc's pretrained VGG16–NetVLAD–Pitts30K baseline aggregates residuals around learned feature clusters. Official preprocessing and checkpoint whitening produce 4,096-dimensional unit descriptors. Both methods rank by cosine similarity.
- **Geometric verification (GV).** CUDA SuperPoint detects up to 2,048 keypoints per image. LightGlue matches them, then OpenCV fits a fundamental matrix with RANSAC in original image pixels. The standard settings are 2 px, 0.999 confidence, a 50,000-iteration cap, at least 30 inliers, and an inlier ratio of at least 0.30. GV checks the Top 5 and selects the first accepted candidate in retrieval order.

### AVGR components

The live app and test benchmark load the frozen parameters from `data/avgr_development/summary.json`.

| Component | Frozen behavior |
| --- | --- |
| **A — Visual-Geometric Re-ranking** | Ranks eligible candidates by visual prior `V = exp(-(s1-si)/0.1)`, normalized inlier count `N = min(inliers/100,1)`, and inlier ratio `R`. A alone scores `0.60V + 0.30N + 0.10R`. |
| **B — Spatial Inlier Coverage** | Takes the smaller of the query and reference 4 × 4 inlier-grid occupancy fractions as `C`. The score becomes `0.55V + 0.25N + 0.10R + 0.10C`. |
| **C — Adaptive Verification Threshold** | Rejects a cosine gap above 0.10. Rank 1 can qualify with 15 inliers if similarity is at least 0.40, the rank-1/rank-2 margin is at least 0.08, the inlier ratio is at least 0.35, and coverage is at least 37.5%. |
| **D — Adaptive Top-K Search** | Checks 1 → 3 → 5 candidates. It stops early if an eligible leader has at least 60 inliers, ratio 0.40, coverage 37.5%, and a score strictly above every unseen candidate’s bound `0.55V + 0.45`. |

The website displays **D** and **ABCD**. The replay code and original experiment files retain the identifiers `E` and `ABCE`.

## Saved results and limitations

The middle route block is development (40 queries). The two outer blocks are held-out test (80 queries). Steps 2–10 are implemented, and the baseline, development, and comparative test reports are present. The saved test report's development-summary hash matches the current frozen configuration.

**Held-out test, saved live benchmark.** Accuracy is correct selections divided by all queries. Precision is correct selections divided by accepted queries. Times are synchronized per-query latencies excluding model setup and visualization. [Test summary](data/comparative_test/summary.json)

| System | Accuracy | Precision | False accepts | Rejections | Mean / P95 ms | Verified / query |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NetVLAD | 17.50% | 17.50% | 66 | 0 | 36.15 / 34.92 | 0.00 |
| NetVLAD + GV | 28.75% | 58.97% | 16 | 41 | 391.14 / 704.59 | 5.00 |
| NetVLAD + AVGR | 31.25% | 64.10% | 14 | 41 | 356.61 / 657.72 | 4.47 |
| SALAD | 90.00% | 90.00% | 8 | 0 | 34.06 / 49.03 | 0.00 |
| SALAD + GV | 88.75% | 97.26% | 2 | 7 | 415.16 / 589.62 | 5.00 |
| SALAD + AVGR | 91.25% | 97.33% | 2 | 5 | 219.36 / 524.94 | 2.40 |

Cached and live selections agreed on all 80 queries for each system, counting mutual rejection as agreement. Test Recall@1/5/10 was 90.00% / 97.50% / 100.00% for SALAD and 17.50% / 31.25% / 38.75% for NetVLAD. On development, GV → ABCD accuracy was 82.5% → 85.0% for SALAD and 35.0% → 37.5% for NetVLAD. [Baseline summary](data/evaluation/summary.json) · [Development summary](data/avgr_development/summary.json)

The experiment covers one route and two traversals. GPS proximity can label views with little photographic overlap. Repeated structures, weak texture, moving objects, and limited parallax can undermine verification. The system identifies a reference frame and does not recover a metric pose. Cached timings are estimates, and live timings depend on the host and workload.

## Set up a new Windows computer

Use 64-bit Windows, PowerShell, Git, uv, Python 3.12, and an NVIDIA GPU with a CUDA 12.8-compatible driver for live inference. The project used an RTX 3060 Laptop GPU with 6 GB VRAM and driver 581.95. The PyTorch wheels include the CUDA runtime, so a separate CUDA Toolkit installation is unnecessary. `pyproject.toml` and `uv.lock` define PyTorch 2.8.0 and torchvision 0.23.0 with `cu128`, OpenCV, LightGlue, the hloc extra, and the Streamlit extra. [CUDA release notes](https://docs.nvidia.com/cuda/archive/12.8.2/) · [uv installation](https://docs.astral.sh/uv/getting-started/installation/)

Install Git and uv if missing, reopen PowerShell, and substitute your actual project path.

```powershell
winget install --id Git.Git -e
winget install --id astral-sh.uv -e
```

```powershell
Set-Location -LiteralPath 'C:\path\to\SALAD_Localization_Demo'
uv python install 3.12
uv sync --locked --python 3.12 --extra netvlad --extra demo
nvidia-smi
uv run --no-sync python -c "import torch; print(torch.__version__, torch.version.cuda, torch.cuda.is_available())"
```

Expect `2.8.0+cu128`, `12.8`, and `True` for CUDA. A teammate can also use a browser on a computer without CUDA if the app runs on another teammate's GPU host.

### Data, indexes, and model weights

For a handover, copy `data/prepared/`, both `data/retrieval/*_index.pt` files, and the complete `data/evaluation/`, `data/avgr_development/`, and `data/comparative_test/` folders. The frozen summary is required for live AVGR. The evaluation CSV and compressed geometry evidence support cached preset inspection. Keep `data/raw/` if the team needs to reproduce preparation or validate the original GPS rows. Preserve relative paths.

The app checks **all** model caches before live inference. Copy the complete cached repository folders and weight files below from a trusted team machine, or prime them using the commands below. Inspect the destination with:

```powershell
uv run --no-sync python -c "import torch; print(torch.hub.get_dir())"
```

| Paths relative to the printed hub directory |
| --- |
| `serizba_salad_main/` and `facebookresearch_dinov2_main/` with their `hubconf.py` files |
| `checkpoints/dino_salad.ckpt` and `checkpoints/dinov2_vitb14_pretrain.pth` |
| `checkpoints/superpoint_v1.pth` and `checkpoints/superpoint_lightglue_v0-1_arxiv.pth` |
| `netvlad/VGG16-NetVLAD-Pitts30K.mat` |

On a fresh machine without the prepared data or indexes, run only the applicable commands below. Preparation downloads `webcam_video.avi` and `fGPS.txt` for the two traversals from the pinned dataset revision. Indexing loads the pretrained global models, and the last command primes the SuperPoint and LightGlue cache. First use can download model assets. If the indexes were copied and only the weights are missing, prime SALAD and NetVLAD with the single-query commands instead of rebuilding the indexes.

```powershell
uv run --no-sync python .\prepare_dataset.py --output-dir .\data
uv run --no-sync python .\retrieve_salad.py index
uv run --no-sync python .\retrieve_salad.py --method netvlad index
uv run --no-sync python .\verify_salad.py .\data\prepared\query\frame_000000.jpg --top-k 1 --output-dir .\data\setup_geometry
```

For copied indexes with missing global model weights:

```powershell
uv run --no-sync python .\retrieve_salad.py query .\data\prepared\query\frame_000000.jpg --top-k 1 --output .\data\setup_salad.png
uv run --no-sync python .\retrieve_salad.py --method netvlad query .\data\prepared\query\frame_000000.jpg --top-k 1 --output .\data\setup_netvlad.png
```

Use fresh setup output names if they already exist. Copy the original experiment folders for a matching Results page and frozen AVGR configuration.

### Launch and share

**Local access.** Run this from the project directory and open [127.0.0.1:8501](http://127.0.0.1:8501). This address is local-only. It points to the computer running the browser, and binding to it prevents access from other LAN devices.

```powershell
uv run --no-sync streamlit run .\app.py --server.address=127.0.0.1 --server.port=8501
```

**LAN access.** Stop the local instance with Ctrl+C. On a trusted private network, run the following on the GPU host. Find the host's active LAN IPv4 address in `ipconfig` and have teammates open `http://HOST_IP:8501`, substituting that address. If Windows Firewall prompts, allow access on the private network only. Keep the host running. The app has no sign-in, so keep it off public networks. [Streamlit server configuration](https://docs.streamlit.io/develop/api-reference/configuration/config.toml)

```powershell
ipconfig
uv run --no-sync streamlit run .\app.py --server.address=0.0.0.0 --server.port=8501
```

Share source and the lockfile through the team repository. Share the data and model bundle separately through team storage where redistribution terms allow it. Exclude `.venv/` and `__pycache__/`. Review [dataset attribution and terms](https://researchdata.edu.au/vision-gps-testing-temporal-mapping/448380/) before packaging material. Keep the original experiment directories and frozen summary read-only by convention. Use a new output directory for approved follow-up runs and avoid selecting parameters on the test split.

## Website walkthrough

| Page | What to do |
| --- | --- |
| **Live Demo** | Choose preset frame **0**, **14277**, **15843**, or **20300**, select any prepared query, or upload a JPEG, PNG, or WebP. Choose SALAD or NetVLAD and Retrieval only, GV, or AVGR. Submit **Localize image**. Inspect the selected frame, original rank, cosine and AVGR scores where available, Top-K thumbnails, and measured latency. Top-K displayed controls the gallery. Verification uses the original Top 5. |
| **Geometric Verification** | Switch between **Latest live run** and **Cached preset**. Select an examined rank, toggle outliers, and inspect the green inliers, red outliers, decision reason, and coverage grids on both images. Cached GPS labels are evaluation annotations. |
| **AVGR** | Read the component explanations and frozen gates. After a live AVGR run, inspect V/N/R/C, eligibility, the leader and unseen bound at each reached checkpoint, and the number of skipped candidates. |
| **Results** | Select Development or Test. For Test, choose cached replay or recorded live benchmark. Compare the six systems, cumulative ablations, saved figures, per-query records, and cached/live agreement. Viewing results does not run models. |
| **Theory** | Read the conceptual explanations, course connections, and limitations. This page is illustrative. |

### Manage custom maps

On **Maps**, import a named ZIP of reference photos and optionally add a coordinate CSV. Choose the map in **Live Demo** before uploading a query. To remove a map, open **Remove or restore an imported map**, choose it, confirm, and click **Move to Trash**. Its photos and indexes stay in local Trash. Select it under **Map in Trash** and click **Restore map** to make it available again. St Lucia is built in.

## Where to work

| File or folder | Responsibility |
| --- | --- |
| `app.py` | Sidebar, page functions, layout and header styles, text, tables, charts, and image overlays. Edit `correspondence_view` or `coverage_view` for geometry presentation and `results_page` for website charts. |
| `src/salad_localization/demo_live.py` | UI-facing cache loading, GPU model reuse, upload handling, live requests, and cached preset loading. Add UI features here if they need a data adapter. |
| `prepare_dataset.py`, `retrieve_salad.py`, `verify_salad.py` | Data preparation, indexing and retrieval, and single-query verification CLI. |
| `src/salad_localization/{retrieval,matching,verification}/` | Frozen descriptor, matching, and RANSAC implementations. |
| `src/salad_localization/{evaluation,avgr,comparative_evaluation}.py` | Frozen baseline evaluation, ablation replay, and held-out benchmark. |
| `data/`, `pyproject.toml`, `uv.lock` | Dataset, indexes, saved evidence and reports, and reproducible environment. |

## Before final submission

- Walk through all five pages on a second Windows setup. Check a preset, an upload, GV and AVGR evidence, and the saved Results views.
- Rehearse a local and LAN demo. Prepare screenshots or a short backup recording from the saved case studies.
- Finalize the report and slides with dataset and model attribution, the held-out table, a failure case, and the runtime caveat. Archive the exact code, lockfile, and frozen reports used for submission.
