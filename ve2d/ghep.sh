#!/usr/bin/env bash
# ghep.sh <số đoạn> <tổng giây>: nối các đoạn hình, gắn tiếng, chặn khi thiếu khung hoặc lệch thời lượng.
set -euo pipefail
segment_count=$1 total_seconds=$2
mapfile -t segments < <(ls seg/*.mp4 | sort -V)
[ "${#segments[@]}" = "$segment_count" ] || { echo "Thiếu đoạn: ${#segments[@]}/$segment_count"; exit 1; }
printf "file '%s'\n" "${segments[@]}" > doan.txt
ffmpeg -v error -y -f concat -safe 0 -i doan.txt -i tieng.m4a -map 0:v -map 1:a -c copy -movflags +faststart video.mp4
python3 - "$total_seconds" <<'P'
import json, subprocess, sys
total = float(sys.argv[1])
streams = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', 'video.mp4']))['streams']
by_type = {stream['codec_type']: stream for stream in streams}
frames, expected = int(by_type['video']['nb_frames']), round(total * 24)
audio_seconds = float(by_type['audio']['duration'])
print(f'khung {frames}/{expected}, tiếng {audio_seconds:.2f}s, hình {float(by_type["video"]["duration"]):.2f}s')
sys.exit(0 if frames == expected and abs(audio_seconds - total) < 0.5 else 1)
P
