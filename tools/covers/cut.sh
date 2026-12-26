#!/bin/sh
# 표지 한 장면 뒤에 film.mjs로 찍은 다섯 장면을 이어 미리보기 영상을 만든다. 소리 트랙은 넣지 않는다.
# 사용: sh tools/covers/cut.sh <land|port> <장면 폴더> <저장할 파일>
set -eu
shape=$1; shots=$(cd "$2" && pwd); out=$3; root=$(cd "$(dirname "$0")/../.." && pwd)
if [ "$shape" = land ]; then size=1920:1080; cover=1920x1080; else size=1080:1620; cover=800x1200; fi
work=$(mktemp -d); trap 'rm -r "$work"' EXIT
# 그림 형식이 섞이면 이어 붙일 때 색이 달라지므로 표지도 같은 jpg로 맞춘다.
magick "$root/press/crazygames/cover-$cover.png" -resize "$(echo $size | tr : x)!" -quality 100 -sampling-factor 4:2:0 "$work/cover.jpg"
n=0; while [ $n -lt 18 ]; do printf "file '%s'\nduration 0.0333333333\n" "$work/cover.jpg"; n=$((n+1)); done > "$work/list"
for scene in lock surge monarch graze gatekeeper; do
 for shot in "$shots/$scene-$shape-"*.jpg; do printf "file '%s'\nduration 0.0333333333\n" "$shot"; done
done >> "$work/list"
ffmpeg -v error -y -f concat -safe 0 -i "$work/list" -vf "scale=$size:flags=lanczos,format=yuv420p,setsar=1" -r 30 -c:v libx264 -profile:v high -preset slow -crf 21 -maxrate 14M -bufsize 20M -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart -an "$out"
ffprobe -v error -show_entries stream=codec_type,width,height,r_frame_rate:format=duration,size -of csv=p=0 "$out"
