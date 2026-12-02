"""Import reference-photo maps for the local website."""

import csv
from io import BytesIO, StringIO
import json
from math import isfinite
import os
import re
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from uuid import uuid4
from zipfile import ZipFile

from retrieve_salad import build_index
from .demo_live import gpu_lock, uploaded_image
from .evaluation import require_cached_models


MAPS_ROOT = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "RobustVisualLocalization" / "maps"
ST_LUCIA = "st-lucia"
MAX_ARCHIVE = 200 * 1024**2
MAX_IMAGE = 20 * 1024**2
MAX_IMAGES = 400
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}


def _scan_maps(root):
    maps = {}
    if root.is_dir() and not root.is_symlink():
        for path in sorted(root.glob("*/metadata.json")):
            if not re.fullmatch(r"[0-9a-f]{32}", path.parent.name) or path.parent.is_symlink():
                continue
            try:
                value = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(value["name"], str) and value["frames"]:
                    maps[path.parent.name] = (path.parent, value)
            except (OSError, ValueError, KeyError, TypeError):
                continue
    return maps


def available_maps():
    return _scan_maps(MAPS_ROOT)


def trashed_maps():
    return _scan_maps(MAPS_ROOT / ".trash")


def change_map_status(map_id, *, restore=False):
    """Move an imported map between the active list and recoverable storage."""
    if not re.fullmatch(r"[0-9a-f]{32}", map_id):
        raise ValueError("Only imported maps can be removed or restored.")
    trash = MAPS_ROOT / ".trash"
    with gpu_lock():
        if trash.is_symlink() or (trash.exists() and trash.resolve().parent != MAPS_ROOT.resolve()):
            raise ValueError("The map trash folder must be inside the local map directory.")
        current = (trashed_maps() if restore else available_maps()).get(map_id)
        if current is None:
            raise ValueError("This map has already been moved or is unavailable.")
        source, metadata = current
        if restore and any(
            item["name"].casefold() == metadata["name"].casefold()
            for _, item in available_maps().values()
        ):
            raise ValueError("An active map already uses this name. Remove that map before restoring this one.")
        target = (MAPS_ROOT if restore else trash) / map_id
        if target.exists() or target.is_symlink():
            raise ValueError("This map already exists at the destination.")
        target.parent.mkdir(parents=True, exist_ok=True)
        source.rename(target)
    return metadata["name"]


def coordinates_from_csv(data, names):
    if not data:
        return {}
    if len(data) > 1024**2:
        raise ValueError("The coordinate CSV must be 1 MB or smaller.")

    reader = csv.DictReader(StringIO(data.decode("utf-8-sig"), newline=""))
    if not reader.fieldnames or not {"filename", "latitude", "longitude"} <= set(reader.fieldnames):
        raise ValueError("CSV columns must include filename, latitude, and longitude.")
    coordinates = {}
    for line, row in enumerate(reader, start=2):
        name = (row["filename"] or "").strip().casefold()
        if name not in names or name in coordinates:
            raise ValueError(f"CSV row {line}: unknown or duplicate photo filename.")
        try:
            lat, lon = float(row["latitude"]), float(row["longitude"])
        except (TypeError, ValueError) as error:
            raise ValueError(f"CSV row {line}: enter numeric coordinates.") from error
        if not (isfinite(lat) and isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError(f"CSV row {line}: coordinates are out of range.")
        coordinates[name] = {"latitude": lat, "longitude": lon}
    return coordinates


def import_map(name, archive, coordinate_csv=None):
    name = name.strip()
    if not name or len(name) > 60 or not name.isprintable():
        raise ValueError("Enter a printable map name of 1–60 characters.")
    if len(archive) > MAX_ARCHIVE:
        raise ValueError("The ZIP must be 200 MB or smaller.")

    with ZipFile(BytesIO(archive)) as source:
        photos = []
        names = set()
        expanded_size = 0
        for item in source.infolist():
            original = PurePosixPath(item.filename.replace("\\", "/"))
            if item.is_dir() or original.suffix.lower() not in IMAGE_SUFFIXES:
                continue
            if any(part == "__MACOSX" for part in original.parts) or original.name.startswith("."):
                continue
            filename = original.name.casefold()
            if filename in names:
                raise ValueError(f"Photo filenames must be unique: {original.name}")
            expanded_size += item.file_size
            if len(photos) >= MAX_IMAGES or item.file_size > MAX_IMAGE or expanded_size > MAX_ARCHIVE:
                raise ValueError("Use up to 400 photos, at most 20 MB each and 200 MB in total.")
            names.add(filename)
            photos.append((original.name, item))
        if not photos:
            raise ValueError("Add at least one JPEG, PNG, or WebP photo to the ZIP.")

        positions = coordinates_from_csv(coordinate_csv, names)
        map_id = uuid4().hex
        MAPS_ROOT.mkdir(parents=True, exist_ok=True)
        # Stage outside the published map tree, so a failed index never appears in Live Demo.
        with TemporaryDirectory(prefix=".import-", dir=MAPS_ROOT) as temporary:
            staging = Path(temporary) / "map"
            (staging / "reference").mkdir(parents=True)
            frames = []
            for frame_id, (filename, item) in enumerate(sorted(photos, key=lambda pair: pair[0].casefold())):
                with source.open(item) as file:
                    payload = file.read(MAX_IMAGE + 1)
                if len(payload) > MAX_IMAGE:
                    raise ValueError(f"Photo exceeds 20 MB: {filename}")
                image = uploaded_image(payload)
                relative = f"reference/{frame_id:06d}.jpg"
                image.save(staging / relative, quality=95)
                frames.append({
                    "frame_index": frame_id, "image": relative, "filename": filename,
                    **positions.get(filename.casefold(), {}),
                })
            entries = [{key: frame[key] for key in ("frame_index", "image")} for frame in frames]
            with gpu_lock():
                reserved = {"st lucia", *(item["name"].casefold() for _, item in available_maps().values())}
                if name.casefold() in reserved:
                    raise ValueError("Choose a different name. A map with this name already exists.")
                require_cached_models()
                for method in ("salad", "netvlad"):
                    build_index(staging, staging / f"{method}_index.pt", entries, method=method)
                (staging / "metadata.json").write_text(
                    json.dumps({"name": name, "frames": frames}, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                staging.rename(MAPS_ROOT / map_id)
    return map_id
