#!/usr/bin/env python3
"""Local research tool. The native app does not invoke or bundle FFmpeg."""
import argparse
import json
import subprocess
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if not args.source.is_file() or args.output.exists() or args.output.suffix != ".mp4":
        parser.error("Use an existing local input and a new .mp4 output.")
    source = args.source.resolve()
    output = args.output.resolve()
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(source)],
        check=True, capture_output=True, text=True,
    )
    metadata = json.loads(probe.stdout)
    streams = metadata["streams"]
    compatible = {"video": {"h264"}, "audio": {"aac", "alac"}}
    if ("matroska" not in metadata["format"]["format_name"]
        or sum(stream["codec_type"] == "video" for stream in streams) != 1
        or any(stream["codec_name"] not in compatible.get(stream["codec_type"], {})
               or stream.get("disposition", {}).get("attached_pic") for stream in streams)):
        parser.error("Keep this source in VLC. The prototype cannot preserve all of its tracks.")
    try:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-n", "-i", str(source), "-map", "0",
             "-c", "copy", "-movflags", "+faststart", str(output)],
            check=True,
        )
    except (subprocess.CalledProcessError, KeyboardInterrupt):
        output.unlink(missing_ok=True)
        raise


if __name__ == "__main__":
    main()
