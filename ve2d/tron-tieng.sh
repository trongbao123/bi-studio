#!/usr/bin/env bash
# tron-tieng.sh <tổng giây>: trộn giong.flac với các bài trong nhac/ thành tieng.m4a, nhạc tự nhỏ lại khi có lời.
set -euo pipefail
total_seconds=$1
inputs=() labels='' index=0
for track in nhac/*.mp3; do
  inputs+=(-i "$track")
  labels+="[$index:a]aresample=48000,aformat=channel_layouts=stereo[t$index];"
  index=$((index + 1))
done
joined=$(for ((i = 0; i < index; i++)); do printf '[t%d]' "$i"; done)
ffmpeg -v error -y "${inputs[@]}" -filter_complex "${labels}${joined}concat=n=${index}:v=0:a=1[a]" -map '[a]' nhac.wav
ffmpeg -v error -y -i giong.flac -stream_loop -1 -i nhac.wav -filter_complex "[0:a]loudnorm=I=-16:TP=-2,aresample=48000,aformat=channel_layouts=stereo,asplit[voice][key];[1:a]volume=0.16[music];[music][key]sidechaincompress=threshold=0.05:ratio=4:attack=80:release=900[ducked];[voice][ducked]amix=inputs=2:duration=first:normalize=0,afade=t=out:st=$(python3 -c "print($total_seconds-1)"):d=0.9[a]" -map '[a]' -t "$total_seconds" -c:a aac -b:a 192k tieng.m4a
