"""Check the existing environment and run the local-only project website."""
import argparse
import importlib
import json
from pathlib import Path
import socket
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def check_environment(root=ROOT):
    errors, warnings = [], []
    if sys.version_info[:2] != (3, 12):
        errors.append('Python 3.12 is required. Run the uv setup commands in README.')
    try:
        for name in ('streamlit', 'pandas', 'PIL', 'src.salad_localization.demo_live', 'src.salad_localization.demo_maps'):
            importlib.import_module(name)
    except Exception as error:
        errors.append(f'Dependency check failed: {error}. Run uv sync --locked --python 3.12 --extra netvlad --extra demo')
        return errors, warnings
    for relative in ('app.py', 'data/prepared/metadata.json', 'data/evaluation/per_candidate.csv',
                     'data/evaluation/geometry_evidence.jsonl.gz', 'data/evaluation/summary.json',
                     'data/avgr_development/summary.json', 'data/comparative_test/summary.json'):
        if not (root / relative).is_file():
            errors.append(f'Missing {relative}; restore the prepared data and saved reports described in README_TEAM.md.')
    metadata = root / 'data/prepared/metadata.json'
    if metadata.is_file():
        try:
            splits = json.loads(metadata.read_text(encoding='utf-8'))['splits']
            missing = [frame['image'] for split in splits.values() for frame in split['frames']
                       if not (root / 'data/prepared' / frame['image']).is_file()]
            if missing:
                errors.append(f'Missing {len(missing)} prepared photos; first: {missing[0]}')
        except (ValueError, KeyError, TypeError) as error:
            errors.append(f'Prepared metadata could not be read: {error}')
    import torch
    from src.salad_localization.evaluation import require_cached_models
    if not torch.cuda.is_available():
        warnings.append('CUDA unavailable: Challenge and saved results work; live inference and map indexing require an NVIDIA GPU.')
    try:
        require_cached_models()
    except FileNotFoundError:
        warnings.append('Model cache incomplete: prepare weights using README_TEAM.md before live inference.')
    for name in ('salad', 'netvlad'):
        if not (root / f'data/retrieval/{name}_index.pt').is_file():
            warnings.append(f'{name} index missing: build/copy it before live inference. Saved pages remain available.')
    return errors, warnings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8501)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('port must be between 1 and 65535')
    print('Checking the local website environment...', flush=True)
    errors, warnings = check_environment()
    for message in warnings:
        print('NOTE:', message, flush=True)
    for message in errors:
        print('ERROR:', message, flush=True)
    if errors:
        return 1
    print('Environment and saved data checks passed.', flush=True)
    if args.check:
        return 0
    with socket.socket() as probe:
        if probe.connect_ex(('127.0.0.1', args.port)) == 0:
            print(f'Port {args.port} is occupied. Stop the existing server, or use -Port <number>. No process was stopped.')
            return 1
    url = f'http://127.0.0.1:{args.port}/'
    command = [sys.executable, '-m', 'streamlit', 'run', str(ROOT / 'app.py'),
               '--server.address=127.0.0.1', f'--server.port={args.port}',
               '--server.headless=true', '--browser.gatherUsageStats=false']
    process = subprocess.Popen(command, cwd=ROOT)
    try:
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            if process.poll() is not None:
                return process.returncode or 1
            try:
                with urlopen(url + '_stcore/health', timeout=1) as response:
                    if response.status == 200:
                        break
            except (URLError, TimeoutError, OSError):
                time.sleep(.3)
        else:
            print('Server did not become ready within 45 seconds. Review the output above.')
            return 1
        print(f'Website ready: {url}\nKeep this terminal open. Press Ctrl+C to stop.', flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        return process.wait()
    except KeyboardInterrupt:
        return 0
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    raise SystemExit(main())
