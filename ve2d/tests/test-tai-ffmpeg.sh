#!/usr/bin/env bash
# Giả lập apt-get treo rồi chạy được, và treo mãi.
set -uo pipefail
script=$(cd "$(dirname "$0")/.." && pwd)/tai-ffmpeg.sh
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
printf '#!/usr/bin/env bash\nexec "$@"\n' > "$work/sudo"
cat > "$work/apt-get" <<'A'
#!/usr/bin/env bash
echo x >> "$COUNT_FILE"
[ "$(wc -l < "$COUNT_FILE")" -le "$HANG_CALLS" ] && exec sleep 20
exit 0
A
chmod +x "$work/sudo" "$work/apt-get"
export PATH="$work:$PATH" LIMIT_SECONDS=1 COUNT_FILE="$work/count" MIRROR_FILE="$work/mirrors"
failed=0
expect() { if [ "$2" = "$3" ]; then echo "đạt: $1"; else echo "HỎNG: $1 ($2, cần $3)"; failed=1; fi; }
: > "$COUNT_FILE"; echo cu > "$MIRROR_FILE"; HANG_CALLS=2 bash "$script" > "$work/out"; expect "treo 2 lần rồi được" $? 0
expect "lần 3 đổi sang kho gốc" "$(cat "$MIRROR_FILE")" "http://archive.ubuntu.com/ubuntu/"
expect "xong ở lần 3" "$(grep -c 'lần 3$' "$work/out")" 1
: > "$COUNT_FILE"; HANG_CALLS=99 bash "$script" > "$work/out"; expect "treo mãi thì báo lỗi" $? 1
exit $failed
