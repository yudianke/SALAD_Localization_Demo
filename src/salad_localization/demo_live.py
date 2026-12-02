"""Read-only data access and live CUDA execution for the Streamlit demo."""

from contextlib import contextmanager
import gzip
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from time import perf_counter

from PIL import Image
import streamlit as st
import torch

from retrieve_salad import descriptor_backend, validate_descriptors
from verify_salad import load_rgb
from .avgr import EVIDENCE_ID, replay
from .comparative_evaluation import LiveGeometry, freeze_config
from .evaluation import MAX_KEYPOINTS, VERIFY_K, cuda_elapsed, require_cached_models
from .matching.superpoint_lightglue import LocalMatcher
from .verification.ransac import RansacConfig


ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
PREPARED = DATA / "prepared"
PRESETS = (0, 14277, 15843, 20300)
MODE_LABELS = {"retrieval": "Retrieval only", "gv": "Geometric verification", "avgr": "AVGR"}
METHOD_LABELS = {"salad": "SALAD", "netvlad": "NetVLAD"}


@st.cache_data(show_spinner=False)
def _read_json(path, revision):
    return json.loads(path.read_text(encoding="utf-8"))


def read_saved(path):
    return _read_json(path, path.stat().st_mtime_ns)


def manifest():
    return read_saved(PREPARED / "metadata.json")["splits"]


@st.cache_data(show_spinner=False)
def _frozen_config(path, revision):
    return freeze_config(path)[0]


def frozen_config():
    path = DATA / "avgr_development" / "summary.json"
    return _frozen_config(path, path.stat().st_mtime_ns)


@st.cache_resource(show_spinner=False)
def gpu_lock():
    return Lock()


@st.cache_resource(show_spinner=False)
def _extractor(method):
    extractor_type, _ = descriptor_backend(method)
    extractor = extractor_type(batch_size=1)
    extractor.model.cpu()
    return extractor


@st.cache_resource(show_spinner=False)
def _matcher():
    matcher = LocalMatcher(max_keypoints=MAX_KEYPOINTS)
    matcher.extractor.cpu()
    matcher.matcher.cpu()
    return matcher


@st.cache_resource(show_spinner=False)
def _index(method, path, revision, entries):
    cache = torch.load(path, map_location="cpu", weights_only=True)
    expected = [{"frame_index": frame_id, "image": image} for frame_id, image in entries]
    if cache.get("method", "salad") != method or cache["entries"] != expected:
        raise ValueError("The cached index does not match this descriptor or prepared manifest.")
    descriptors = cache["descriptors"]
    validate_descriptors(descriptors, len(expected), descriptor_backend(method)[1])
    return descriptors


@contextmanager
def active_on_cuda(device, *models):
    try:
        for model in models:
            model.to(device)
        torch.cuda.synchronize(device)
        yield
    finally:
        for model in models:
            model.cpu()


def uploaded_image(contents):
    with Image.open(BytesIO(contents)) as source:
        if source.format not in {"JPEG", "PNG", "WEBP"}:
            raise ValueError("Choose a JPEG, PNG, or WebP image.")
        if source.width * source.height > 24_000_000:
            raise ValueError("Choose an image with at most 24 megapixels.")
        return source.convert("RGB")


def live_query(method, mode, top_k, frame, upload_bytes, upload_name, *, custom_map=None):
    reference_root, map_name = PREPARED, "St Lucia"
    if custom_map is None:
        frames = manifest()["database"]["frames"]
        index_path = DATA / "retrieval" / f"{method}_index.pt"
    else:
        reference_root, metadata = custom_map
        map_name = metadata["name"]
        frames = metadata["frames"]
        index_path = reference_root / f"{method}_index.pt"
    entries = tuple((item["frame_index"], item["image"]) for item in frames)
    config = frozen_config() if mode == "avgr" else None
    query_label = f"Prepared query {frame['frame_index']}" if frame else upload_name
    query_id = frame["frame_index"] if frame else "upload"

    with TemporaryDirectory() as temporary:
        if frame:
            query_path = PREPARED / frame["image"]
            query_image = load_rgb(query_path)
        else:
            query_image = uploaded_image(upload_bytes)
            query_path = Path(temporary) / "query_image"
            query_path.write_bytes(upload_bytes)

        with gpu_lock(), torch.inference_mode():
            if not torch.cuda.is_available():
                raise RuntimeError("Live inference requires the project's CUDA-enabled environment.")
            require_cached_models()
            descriptors = _index(method, index_path, index_path.stat().st_mtime_ns, entries)
            extractor = _extractor(method)
            with active_on_cuda(extractor.device, extractor.model):
                start = perf_counter()
                query_descriptor = extractor.extract(query_path)
                descriptor_ms = cuda_elapsed(start)
            validate_descriptors(query_descriptor.unsqueeze(0), 1, descriptor_backend(method)[1])

            start = perf_counter()
            scores = (descriptors @ query_descriptor).clamp(-1, 1)
            ranked = torch.argsort(scores, descending=True, stable=True)[: max(top_k, VERIFY_K)].tolist()
            candidates = [
                {
                    "rank": rank, "database_frame_index": entries[row][0],
                    "image": entries[row][1], "similarity": scores[row].item(),
                    **({key: frames[row][key] for key in ("filename", "latitude", "longitude")
                        if key in frames[row]} if custom_map is not None else {}),
                    "evidence_id": f"{query_id}:{entries[row][0]}",
                }
                for rank, row in enumerate(ranked, start=1)
            ]
            ranking_ms = (perf_counter() - start) * 1000
            if not candidates:
                raise ValueError("The database index contains no images.")

            winner, details, observed, stopped, local_ms = candidates[0], [], {}, False, 0.0
            if mode != "retrieval":
                matcher = _matcher()
                shortlist = candidates[:VERIFY_K]
                paths = {item["database_frame_index"]: reference_root / item["image"] for item in shortlist}
                with active_on_cuda(matcher.device, matcher.extractor, matcher.matcher):
                    start = perf_counter()
                    evidence = LiveGeometry(matcher, query_path, shortlist, paths, RansacConfig())
                    if mode == "avgr":
                        details, winner, stopped = replay(shortlist, evidence, "ABCE", config)
                    else:
                        winner = None
                        for item in shortlist:
                            pair = evidence[item["evidence_id"]]
                            if winner is None and pair["geometry_accepted"]:
                                winner = item
                    local_ms = cuda_elapsed(start)
                    observed = evidence.observed

    return {
        "source": "Live inference", "method": method, "mode": mode, "query_image": query_image,
        "query_label": query_label, "candidates": candidates, "display_k": top_k, "winner": winner,
        "reference_root": reference_root, "reference_frames": frames, "map_name": map_name,
        "observed": observed, "details": details, "stopped": stopped, "config": config,
        "runtime": {
            "Descriptor extraction": descriptor_ms, "Cosine ranking": ranking_ms,
            "Local verification": local_ms,
        },
    }


@st.cache_data(show_spinner=False)
def _cached_case(query_id, method, csv_path, evidence_path, csv_revision, evidence_revision):
    import csv

    with csv_path.open(encoding="utf-8", newline="") as source:
        rows = [
            row for row in csv.DictReader(source)
            if row["query_frame_index"] == str(query_id) and row["method"] == method
        ]
    candidates = [
        {
            "rank": int(row["rank"]), "database_frame_index": int(row["database_frame_index"]),
            "image": row["database_image"], "similarity": float(row["similarity"]),
            "evidence_id": row["evidence_id"], "gps_match": row["gps_match"] == "True",
        }
        for row in sorted(rows, key=lambda row: int(row["rank"]))
        if row["evidence_id"]
    ]
    wanted = {item["evidence_id"] for item in candidates}
    observed = {}
    with gzip.open(evidence_path, "rt", encoding="utf-8") as source:
        for line in source:
            prefix = EVIDENCE_ID.match(line)
            if prefix is not None and prefix[1] in wanted:
                observed[prefix[1]] = json.loads(line)
            if observed.keys() == wanted:
                break
    return candidates, observed


def cached_case(query_id, method):
    folder = DATA / "evaluation"
    csv_path = folder / "per_candidate.csv"
    evidence_path = folder / "geometry_evidence.jsonl.gz"
    candidates, observed = _cached_case(
        query_id, method, csv_path, evidence_path,
        csv_path.stat().st_mtime_ns, evidence_path.stat().st_mtime_ns,
    )
    frames = {item["frame_index"]: item for item in manifest()["query"]["frames"]}
    frame = frames[query_id]
    return {
        "source": "Cached evaluation", "method": method, "mode": "gv",
        "query_label": f"Prepared query {query_id}", "query_image": load_rgb(PREPARED / frame["image"]),
        "candidates": candidates, "observed": observed, "details": [],
    }
