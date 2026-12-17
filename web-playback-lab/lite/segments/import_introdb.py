#!/usr/bin/env python3
"""Convert an IntroDB export into title shards used by the Lite player."""
import argparse
import csv
import gzip
import hashlib
import io
import json
import re
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    export = next(item for item in manifest["files"] if item["name"] == "segments.csv.gz")
    archive = args.archive.read_bytes()
    if hashlib.sha256(archive).hexdigest() != export["sha256"]:
        parser.error("archive does not match the export manifest")

    shards = {str(i).zfill(2): {} for i in range(100)}
    with io.StringIO(gzip.decompress(archive).decode("utf-8")) as rows:
        for row in csv.DictReader(rows):
            imdb = row["imdb_id"]
            segment = row["segment"]
            if not re.fullmatch(r"tt\d{7,}", imdb) or segment not in ("intro", "outro"):
                continue
            start, end = int(row["start_ms"]), int(row["end_ms"])
            if start < 0 or end <= start or float(row["confidence"]) < 0.7:
                continue
            title = imdb if row["is_movie"] == "t" else f"{imdb}:{row['season']}:{row['episode']}"
            shards[imdb[-2:]].setdefault(title, {})[segment] = [start, end]

    directory = Path(__file__).resolve().parent
    for key, titles in shards.items():
        (directory / f"{key}.json").write_text(json.dumps(titles, separators=(",", ":"), sort_keys=True) + "\n")
    (directory / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
