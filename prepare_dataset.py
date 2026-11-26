"""Prepare the two UQ St Lucia traversals for visual localization."""

import argparse
from bisect import bisect_left
import csv
from dataclasses import asdict, dataclass
import json
from math import asin, cos, isfinite, radians, sin, sqrt
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from urllib.request import urlopen

import cv2


SOURCE = "https://huggingface.co/datasets/medwa126/UQStLuciaMultipleToD"
REVISION = "fbe3e2a5fbbb84f4367ad968b0eb2a3272c48b7c"
SPLITS = {"database": ("180809_1545", 400), "query": ("100909_0845", 120)}
SOURCE_FILES = ("webcam_video.avi", "fGPS.txt")
RADIUS_M = 25.0
EARTH_RADIUS_M = 6_371_008.8


@dataclass(frozen=True)
class Position:
    frame_index: int
    latitude: float
    longitude: float


def fetch_traversal(raw_root: Path, traversal: str) -> dict[str, Path]:
    folder = raw_root / traversal
    folder.mkdir(parents=True, exist_ok=True)
    files = {}
    for name in SOURCE_FILES:
        destination = folder / name
        if not destination.is_file():
            url = f"{SOURCE}/resolve/{REVISION}/{traversal}/{name}"
            print(f"Downloading {traversal}/{name}", flush=True)
            with TemporaryDirectory(dir=folder) as temporary:
                partial = Path(temporary) / name
                with urlopen(url, timeout=60) as response, partial.open("wb") as output:
                    shutil.copyfileobj(response, output, length=1024 * 1024)
                partial.replace(destination)
        files[name] = destination
    return files


def load_positions(path: Path) -> tuple[int, list[Position]]:
    # Each physical row belongs to the same zero-based frame index, even
    # when that row has no usable GPS fix.
    frame_count = 0
    positions = []
    with path.open(encoding="utf-8-sig", newline="") as source:
        for index, row in enumerate(csv.reader(source)):
            frame_count += 1
            if not row or any(not value.strip() for value in row):
                continue
            try:
                raw_latitude, longitude = map(float, row)
            except ValueError as error:
                raise ValueError(f"{path}, row {index + 1}: expected latitude,longitude") from error

            # fGPS stores southern latitude as a positive magnitude.
            latitude = -abs(raw_latitude)
            if (
                isfinite(latitude)
                and isfinite(longitude)
                and -90 <= latitude < 0
                and 0 < longitude <= 180
            ):
                positions.append(Position(index, latitude, longitude))
    if not positions:
        raise ValueError(f"No valid GPS fixes in {path}")
    return frame_count, positions


def distance_m(first: Position, second: Position) -> float:
    lat_a = radians(first.latitude)
    lat_b = radians(second.latitude)
    delta_lon = radians(second.longitude - first.longitude)
    haversine = sin((lat_b - lat_a) / 2) ** 2 + cos(lat_a) * cos(lat_b) * sin(delta_lon / 2) ** 2
    return 2 * EARTH_RADIUS_M * asin(sqrt(min(1.0, haversine)))


def sample_positions(positions: list[Position], target_count: int) -> list[Position]:
    cumulative = [0.0]
    for first, second in zip(positions, positions[1:]):
        cumulative.append(cumulative[-1] + distance_m(first, second))

    if cumulative[-1] == 0:
        return positions[:1]

    # Use the first frame at each new cumulative distance so stationary
    # segments do not consume multiple sample slots.
    moving_indices = [0]
    for index in range(1, len(cumulative)):
        if cumulative[index] > cumulative[index - 1]:
            moving_indices.append(index)

    distances = [cumulative[index] for index in moving_indices]
    count = min(target_count, len(distances))
    selected = []
    previous = -1
    for slot in range(count):
        target = cumulative[-1] * slot / (count - 1)
        lower = previous + 1
        upper = len(distances) - (count - slot)
        right = min(upper, bisect_left(distances, target, lower, upper + 1))
        left = max(lower, right - 1)
        closest = min((left, right), key=lambda index: (abs(distances[index] - target), index))
        selected.append(positions[moving_indices[closest]])
        previous = closest
    return selected


def extract_frames(
    video: Path, gps_rows: int, positions: list[Position], output: Path
) -> list[dict]:
    output.mkdir()
    paths = {
        position.frame_index: output / f"frame_{position.frame_index:06d}.jpg"
        for position in positions
    }
    capture = cv2.VideoCapture(str(video))
    decoded = 0
    try:
        if not capture.isOpened():
            raise RuntimeError(f"Could not open video: {video}")
        while capture.grab():
            if decoded >= gps_rows:
                raise RuntimeError(f"{video}: more video frames than GPS rows")
            if decoded in paths:
                success, frame = capture.retrieve()
                if not success:
                    raise RuntimeError(f"{video}: failed to decode frame {decoded}")
                saved, image = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 95])
                if not saved:
                    raise RuntimeError(f"{video}: failed to encode frame {decoded}")
                paths[decoded].write_bytes(image.tobytes())
            decoded += 1
    finally:
        capture.release()
    if decoded != gps_rows:
        raise RuntimeError(f"{video}: found {decoded} video frames for {gps_rows} GPS rows")
    return [
        {
            **asdict(position),
            "image": f"{output.name}/{paths[position.frame_index].name}",
        }
        for position in positions
    ]


def build_ground_truth(database: list[Position], queries: list[Position]) -> list[dict]:
    ground_truth = []
    for query in queries:
        matches = []
        for reference in database:
            distance = distance_m(query, reference)
            if distance <= RADIUS_M:
                matches.append({"database_frame_index": reference.frame_index, "distance_m": distance})
        matches.sort(key=lambda match: (match["distance_m"], match["database_frame_index"]))
        ground_truth.append(
            {"query_frame_index": query.frame_index, "has_match": bool(matches), "matches": matches}
        )
    return ground_truth


def prepare_dataset(root: Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    destination = root / "prepared"
    if destination.exists():
        raise FileExistsError(f"{destination} already exists. Choose a new --output-dir to prepare again.")

    with TemporaryDirectory(dir=root) as temporary:
        staging = Path(temporary) / "prepared"
        staging.mkdir()
        metadata = {
            "source": SOURCE,
            "source_revision": REVISION,
            "source_files_per_traversal": list(SOURCE_FILES),
            "sampling": "Nearest unique frames to evenly spaced cumulative GPS distances",
            "frame_index_base": 0,
            "ground_truth_radius_m": RADIUS_M,
            "earth_radius_m": EARTH_RADIUS_M,
            "splits": {},
        }
        samples = {}
        for split, (traversal, count) in SPLITS.items():
            files = fetch_traversal(root / "raw" / REVISION, traversal)
            gps_rows, positions = load_positions(files["fGPS.txt"])
            samples[split] = sample_positions(positions, count)
            frames = extract_frames(files["webcam_video.avi"], gps_rows, samples[split], staging / split)
            metadata["splits"][split] = {
                "traversal": traversal,
                "gps_rows": gps_rows,
                "video_frames": gps_rows,
                "valid_gps_rows": len(positions),
                "target_images": count,
                "image_count": len(frames),
                "frames": frames,
            }

        ground_truth = build_ground_truth(samples["database"], samples["query"])
        metadata["unmatched_queries"] = sum(not query["has_match"] for query in ground_truth)
        for filename, content in (
            ("metadata.json", metadata),
            ("ground_truth.json", ground_truth),
        ):
            (staging / filename).write_text(json.dumps(content, indent=2) + "\n", encoding="utf-8")
        staging.rename(destination)

    print(f"Prepared {len(samples['database'])} database and {len(samples['query'])} query images.")
    print(f"Unmatched queries: {metadata['unmatched_queries']}. Output: {destination}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=Path("data"))
    args = parser.parse_args()
    try:
        prepare_dataset(args.output_dir.resolve())
    except (OSError, RuntimeError, ValueError, cv2.error) as error:
        parser.exit(1, f"Dataset preparation failed: {error}\n")


if __name__ == "__main__":
    main()
