#!/usr/bin/env bash
# Generate deterministic short sources for hardware and host checks.
set -euo pipefail
out=${1:?Supply an output directory}
mkdir -p "$out"
printf '1\n00:00:00,200 --> 00:00:01,700\nLab subtitle fixture\n' > "$out/fixture.srt"
ffmpeg -y -v error -f lavfi -i 'testsrc2=s=1920x1080:r=24:d=2' \
  -f lavfi -i 'sine=f=440:r=48000:d=2' -f lavfi -i 'sine=f=880:r=48000:d=2' \
  -i "$out/fixture.srt" -map 0:v -map 1:a -map 2:a -map 3:s \
  -c:v libx264 -threads:v 2 -profile:v high -pix_fmt yuv420p -c:a:0 ac3 -c:a:1 aac \
  -c:s srt "$out/1080p-h264-ac3-aac.mkv"
ffmpeg -y -v error -f lavfi -i 'testsrc2=s=1280x720:r=24:d=2' -f lavfi -i 'sine=r=48000:d=2' \
  -vf "setpts=PTS+if(gte(N\,24)\,6\,0)" -fps_mode passthrough \
  -c:v libx264 -threads:v 2 -pix_fmt yuv420p -c:a aac "$out/720p-h264-aac-gap.mkv"
ffmpeg -y -v error -f lavfi -i 'testsrc2=s=320x180:r=24:d=2' \
  -c:v libvpx-vp9 -threads 2 "$out/unsupported-vp9.mkv"
for fixture in "$out"/*.mkv; do
  ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate -of compact "$fixture"
  ffmpeg -xerror -v error -i "$fixture" -map 0:v -map '0:a?' -fps_mode passthrough -enc_time_base:v 1:1000 -f null -
done
