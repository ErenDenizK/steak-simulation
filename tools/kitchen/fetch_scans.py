"""Downloads the CC0 scans that `build.py` needs from Poly Haven.

Usage: python fetch_scans.py SCANS_DIR
"""

import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

API = "https://api.polyhaven.com/files/"
SURFACES = ("wood_table_worn", "white_plaster_02")
MODELS = ("wooden_cutting_board", "brass_pan_01", "yellow_onion")
HDRI = "artist_workshop"
MAPS = {"Diffuse": "diff", "Rough": "rough", "nor_gl": "nor"}


def get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "asset-fetch"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def list_downloads() -> list[tuple[str, str]]:
    """Returns pairs of URL and path below the scans folder."""
    downloads = []
    for name in SURFACES:
        files = json.loads(get(API + name))
        for source, suffix in MAPS.items():
            downloads.append((files[source]["2k"]["jpg"]["url"], f"surfaces/{name}_{suffix}.jpg"))
    for name in MODELS:
        gltf = json.loads(get(API + name))["gltf"]["1k"]["gltf"]
        downloads.append((gltf["url"], f"models/{name}/{name}.gltf"))
        for path, file in gltf["include"].items():
            if ".." in path or path.startswith("/"):
                raise ValueError(f"Unexpected path in {name}: {path}")
            downloads.append((file["url"], f"models/{name}/{path}"))
    files = json.loads(get(API + HDRI))
    downloads.append((files["hdri"]["1k"]["hdr"]["url"], f"hdri/{HDRI}.hdr"))
    return downloads


def main() -> None:
    root = Path(sys.argv[1])

    def save(download: tuple[str, str]) -> None:
        url, path = download
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(get(url))

    downloads = list_downloads()
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(save, downloads))
    print(f"{len(downloads)} files in {root}")


if __name__ == "__main__":
    main()
