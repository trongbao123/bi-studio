# Task 8 report: QC máy gộp

## Commit
`9ec9de3 feat(qc): QC máy gộp — đứng hình, mất tiếng, rè, lệch phụ đề`

## Files
- `pipeline/qc-machine.ts` (mới) — `machineQc()` (I/O: đo file bằng ffmpeg, chạy blackdetect+freezedetect
  1 lượt, silencedetect+ebur128 peak=true 1 lượt) + các hàm thuần: `durationDriftProblem`, `blackoutProblem`,
  `imageLicenseProblems` (dùng chung với `historyQc`), `parseFreeze`, `parseSilence`, `parseTruePeak`,
  `subtitleDriftProblem`, `technicalScoreOf` (nội bộ). Export type `MachineQc`, `MachineQcProblem`,
  `MachineQcProblemKind`, `MachineQcInput`, hằng `DURATION_DRIFT_TOLERANCE_SECONDS`.
- `pipeline/qc-machine.test.ts` (mới) — test parser thuần với fixture + test 3 hàm dùng chung.
- `pipeline/fixtures/qc/freeze.txt`, `silence.txt`, `truepeak.txt` (mới) — log ffmpeg mẫu
  (`freezedetect`, `silencedetect`, `ebur128=peak=true`).
- `pipeline/qc.ts` — thêm `QC.truePeakDbtp = -1` (ngưỡng rè dùng chung, tránh lặp magic number ở qc-machine.ts).
- `pipeline/history-render.ts` — bỏ `MAX_LENGTH_DRIFT` cục bộ; `historyQc` giờ gọi 3 hàm thuần import từ
  `qc-machine.ts` thay cho logic nội tuyến cũ, giữ đúng danh sách lỗi (string[]) như trước.

## Test
```
node node_modules/vitest/vitest.mjs run pipeline/qc-machine.test.ts pipeline/history-render.test.ts pipeline/qc.test.ts
```
→ 3 file, 34 test PASS (gồm 4 test `historyQc` cũ không đổi — vẫn xanh).

Phủ theo brief: freeze 2 đoạn → 2 vấn đề có `at` (đúng mốc giây); silence 4.2s → 1 vấn đề, 2s (ngưỡng mặc
định 3s) → không (thêm case ngưỡng tuỳ chỉnh thấp hơn thì 2s cũng tính, để chứng minh tham số `minSeconds`
hoạt động đúng); true peak −0.3 dBTP đọc đúng (+ case không có mục True peak → null); lệch phụ đề trung
bình > 0.5s → `subtitle_drift`, lệch nhỏ/thiếu 1 bộ mốc → không báo.

tsc trên 4 file đã sửa: 0 lỗi liên quan (`grep -E "qc-machine|qc\.ts|history-render"` rỗng; lỗi tsc có sẵn
trong repo ở file khác không liên quan).

## Clean code
`bash clean-scan.sh --branch`:
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
⚠️  pipeline/history-render.ts:477: `buildHistoryVideo` đã export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  pipeline/history-transitions.ts:129: `joinWithTransitions` — tên gộp concern bằng "With"
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh
```
Cả 2 warning thuộc code đã có từ trước (không phải do task này sửa): `buildHistoryVideo` ở dòng 477 là hàm
cũ không đổi trong lần diff này; `joinWithTransitions` thuộc `pipeline/history-transitions.ts` — file agent
khác đang sửa song song (không chạm theo chỉ dẫn CONCURRENCY). 0 blocking cho phần việc của task 8.

`eslint` trên 4 file đã sửa: không có output (sạch).

## Bằng chứng clean code `file:symbol`
- `pipeline/qc-machine.ts:durationDriftProblem` — input `(measured, expectedSeconds, toleranceSeconds?)`,
  trả `MachineQcProblem | null` (early return khi trong ngưỡng), 1 trách nhiệm: so lệch thời lượng. Không
  nhận dependency (service/logger) — hàm thuần, bám đúng pattern `judgeQc`/`parseQcLog` đã có trong `qc.ts`
  (exemplar cùng domain).
- `pipeline/qc-machine.ts:parseFreeze` / `parseSilence` / `parseTruePeak` — parser thuần, input là log
  string, output mảng/typed value, không I/O, không ternary lồng (dùng `for...of` + điều kiện tuần tự, theo
  đúng kỹ thuật "đọc tuần tự, đoạn mở không ghép theo chỉ số" mà `parseQcLog` trong `qc.ts` đã dùng).
  `parseSilence` nhận `minSeconds` có default — không phải boolean soup, là ngưỡng có tên.
  `parseTruePeak` không phải verb blacklist (noun "parse" + domain), không bắt đầu bằng
  `handle/process/manage/perform/do/check`.
  Magic number: mọi ngưỡng (`FREEZE_NOISE_DB`, `SILENCE_NOISE_DB`, `SUBTITLE_DRIFT_TOLERANCE_SECONDS`,
  `MAJOR_PROBLEM_SCORE_PENALTY`...) đặt hằng có tên ở đầu file, không literal trần trong biểu thức.
- `pipeline/qc-machine.ts:machineQc` — input 1 object `MachineQcInput` (>2 field nghiệp vụ → typed
  parameter object, đúng chuẩn), output `Promise<MachineQc>`. Đây là file policy/orchestration có I/O
  (ffmpeg) nên KHÔNG đặt trong `*.policy.ts`/`*.util.ts` — nó là entry point gọi I/O trực tiếp (không có
  layer NestJS `@Injectable` trong pipeline/ CLI script, giống cách `qc.ts:measureQc` đã làm — bám exemplar
  hiện hữu, không thêm layer DI mới).
- `pipeline/history-render.ts:historyQc` — không đổi contract (`QcInput -> Promise<string[]>`), chỉ thay
  thân hàm để gọi 3 hàm thuần dùng chung, loại bỏ trùng lặp logic với `qc-machine.ts` (DUP-SYMBOL tránh
  được vì dùng lại, không định nghĩa lại).
- Không interface/enum export mới cần tách file riêng ngoài `MachineQcProblemKind` (union string literal,
  không phải enum) — không vi phạm ENUM-LOCATION.
- TSDoc: mọi export mới có TSDoc tiếng Việt giải thích hợp đồng (không chỉ đọc lại tên hàm), không dùng tag
  lạ ngoài chuẩn, không `{type}` trong mô tả.

## Giả định / việc còn nợ (để reviewer soi)
1. **Phân loại lỗi nặng/nhẹ cho `technicalScore`**: brief chỉ cho công thức `100 − 25/nặng − 5/nhẹ`, không
   liệt kê kind nào nặng/nhẹ. Tôi xếp `duration, black, freeze, silence, clipping, license` = nặng (hỏng kỹ
   thuật hoặc rủi ro pháp lý), `loudness, subtitle_drift` = nhẹ (vẫn xem được). Reviewer nên xác nhận với
   chủ kênh/spec gốc nếu có bảng severity chính thức ở task khác (vd task 9/10 QC AI dùng `major/minor`).
2. **`parseFreeze` bỏ qua đoạn đứng hình chưa đóng khi hết log** (không có `freeze_duration` tương ứng) vì
   signature `parseFreeze(log)` không nhận cửa sổ đo (`seconds`) như `parseQcLog` cũ — không tính được độ
   dài đoạn còn mở. Nếu cần hành vi "đoạn mở tính tới hết video" như `qc.ts:parseQcLog`, cần đổi signature
   (ngoài phạm vi brief task 8, brief ghi rõ chỉ 1 tham số `log`).
3. **`parseSilence` dùng `duration >= minSeconds`** (bao gồm biên) — brief ví dụ 4.2s > 3 báo, 2s < 3 không
   báo, không có case biên đúng 3.0s để chốt `>` hay `>=`; tôi chọn `>=` cho nhất quán với cách đọc "ngưỡng
   tối thiểu". Không ảnh hưởng 2 case trong brief.
4. Không chạm `pipeline/history-transitions.ts` hay file liên quan theo đúng ràng buộc CONCURRENCY; chỉ chạy
   test có liên quan tới task này (không chạy toàn bộ suite) để tránh nhiễu với agent đang sửa song song.

---

## Fix round 1 (review trên 9ec9de3)
Commit: `aaef5c0 fix(qc): round 1 — freeze d=8, phụ đề khớp theo mốc gần nhất, tiêm log cho test, true peak đọc cả dBFS`

### 1. Freeze false positive (map/still legitimately ≥ 2s)
`FREEZE_MIN_SECONDS` đổi `2 → 8`, bằng `QC.maxFreezeSeconds` cũ (ngưỡng đã kiểm chứng trên dữ liệu thật ở
`qc.ts`). Test mới xác nhận `machineQc` phát câu lệnh `freezedetect=n=-60dB:d=8`.

### 2. Subtitle drift pairing theo index → sửa thành khớp theo mốc gần nhất
`subtitleDriftProblem` giờ khớp từng dòng gốc (`cues`) với dòng `alignedCues` có `start` gần nhất, chỉ nhận
trong cửa sổ `SUBTITLE_MATCH_WINDOW_SECONDS = 3`; khớp được dưới `SUBTITLE_MIN_MATCH_RATIO = 0.5` (nửa số
dòng) thì bỏ qua, không báo lệch oan vì dữ liệu chưa đủ tin. Test: 2 bộ cue số dòng khác nhau nhưng mốc gần
nhau → không báo; chỉ khớp được 1/3 dòng (ngoài cửa sổ 3s) → bỏ qua.

### 3. Test formula + machineQc lắp ráp + đoạn còn mở ở cuối log
- Export `technicalScoreOf`, test riêng công thức (0 lỗi → 100; 1 nặng + 1 nhẹ → 70; nhiều lỗi nặng → kẹp
  sàn 0; note "Không đo được" luôn tính nhẹ dù `kind` gốc là lỗi nặng).
- `machineQc` nhận `deps?: { measureDuration?, runFfmpegLog? }` (tham số thứ 2, không đổi hợp đồng
  `MachineQcInput` ở tham số 1) để tiêm log ffmpeg giả — test lắp log mẫu (đứng hình + mất tiếng + rè +
  thiếu giấy phép ảnh) và kiểm điểm trừ đúng công thức, không gọi ffmpeg thật.
- `parseFreeze`/`parseSilence` nhận thêm `totalSeconds` để đóng đoạn còn mở khi hết log (video kết thúc
  giữa lúc đứng hình/mất tiếng) — test xác nhận báo đúng `duration = totalSeconds − at`, không bị bỏ.

### 4. Chạy máy thật trên video đã đăng
Lệnh:
```
ffmpeg -y -t 300 -i https://github.com/trongbao123/ma-ton-studio/releases/download/video-10000/long.mp4 -c copy .render/qc-sample.mp4
```
Chạy `machineQc({ file: ".render/qc-sample.mp4", expectedSeconds: 300 })` (không `cues`) qua script tsx
tạm (`.render/run-qc-sample.ts`, không commit — `.render/` đã có trong `.gitignore`).

Kết quả:
```json
{
  "pass": false,
  "technicalScore": 75,
  "problems": [
    { "kind": "clipping", "note": "Đỉnh âm 0.2 dBTP vượt ngưỡng -1 dBTP — rè" }
  ]
}
```
- Thời lượng, khung đen, đứng hình, mất tiếng: **sạch, 0 báo oan** (đúng kỳ vọng — ngưỡng `d=8` chặn đúng
  các đoạn bản đồ/tư liệu đứng yên hợp lệ ở video này).
- 1 lỗi duy nhất: **true peak thật**, không phải lỗi đo. Trong lúc debug phát hiện bản ffmpeg cài trên máy
  (9.0.2) in nhãn `dBFS` thay vì `dBTP` cho mục "True peak" của `ebur128` — đã sửa `parseTruePeak` đọc cả 2
  nhãn (bug thật, có test riêng). Sau khi sửa, số đọc được là **+0.2 dBTP** (vượt ngưỡng −1 dBTP). Đối
  chiếu bằng `ffmpeg -af volumedetect`: `max_volume: -0.0 dB` trên cả 2 đoạn log (log còn cho thấy
  `[af#0] Reconfiguring filter graph...` — luồng âm chuyển mono → stereo giữa video, nhưng peak đo được ở
  cả 2 đoạn đều sát 0 dBFS) → xác nhận đỉnh âm thật của file gần kịch trần số, không phải nhiễu đo đạc.
  **Quyết định: giữ ngưỡng -1 dBTP** (đúng spec §8.1 "rè, đỉnh > −1 dBTP"), không nới để video này pass —
  đây là video đăng trước khi có QC máy, nhiều khả năng bước trộn tiếng cuối (`history-render.ts`) không có
  limiter/true-peak ceiling (so với `still.ts:episodeMuxArgs` dùng `loudnorm ... TP=-1.5` cho chuyện đời).
  Việc chỉnh pipeline trộn tiếng lịch sử để có headroom nằm ngoài phạm vi task 8 (chỉ làm QC, không sửa
  dựng) — nêu ở đây để reviewer/chủ kênh biết có video cũ sẽ bị `machineQc` chặn nếu chạy lại.

### Minor
- `ebur128=peak=true:framelog=quiet` (đỡ log tần số thấp không cần).
- Thiếu đọc được true peak hoặc LUFS (`ebur128` không trả) → báo lỗi nhẹ `"Không đo được ..."` thay vì âm
  thầm bỏ qua (test riêng, đếm điểm nhẹ dù `kind` gốc `clipping`/`loudness` là lỗi nặng/nhẹ theo bảng —
  `isMinorProblem` ưu tiên tiền tố "Không đo được").
- silencedetect + ebur128 đã gộp 1 lượt `-af` từ bản đầu (không đổi); "cut-rate claim" ở header: đã kiểm
  tra, header hiện tại không nhắc nhịp cắt (task 8 không gộp `judgeQc`/`minCutsPerMin` — vẫn ở `qc.ts`
  riêng), nên không cần sửa thêm.

### Re-run sau fix
```
node node_modules/vitest/vitest.mjs run pipeline/qc-machine.test.ts pipeline/history-render.test.ts pipeline/qc.test.ts
→ 3 file, 49 test PASS
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "qc-machine|qc\.ts|history-render" → rỗng
node node_modules/eslint/bin/eslint.js pipeline/qc-machine.ts pipeline/qc-machine.test.ts pipeline/qc.ts pipeline/history-render.ts → rỗng (sạch)
bash clean-scan.sh --branch → 0 blocking · 2 cảnh báo (cả 2 thuộc code có sẵn/agent khác: buildHistoryVideo
  dòng 477 không đổi trong diff này, joinWithTransitions thuộc pipeline/history-transitions.ts — file agent
  Task 9 đang sửa song song, không chạm theo ràng buộc CONCURRENCY)
```
Chỉ `git add pipeline/qc-machine.ts pipeline/qc-machine.test.ts` (đúng 2 file sửa trong round này), không
đụng `pipeline/qc.ts`/`history-render.ts` (đã ổn từ commit trước) hay file của agent khác.

---

## Fix round 2 (review trên aaef5c0)
Commit: `c0cf967 fix(qc): round 2 — khớp phụ đề 1-1 theo thời gian, bám heading true peak, chặn đỉnh true-peak ở mix cuối`

### 2. Subtitle drift: khớp nhiều-chọn-một → khớp 1-1 theo thời gian
`nearestAlignedDrift` (round 1) tìm mốc canh gần nhất **trong toàn bộ `alignedCues`** cho mỗi dòng — 1 mốc
canh (ví dụ dòng ghép từ 2 dòng gốc sau tách câu khác nhau) có thể bị nhiều dòng gốc cùng chọn, kéo trung
bình lệch sai (ví dụ review nêu: `[1,4,7]` vs `[1.1,7.2]` → dòng 4 "mượn" mốc 1.1 hoặc 7.2 → trung bình lệch
giả ≈ 1.07s).

Sửa bằng `matchedSubtitleDrifts` (`pipeline/qc-machine.ts`): quét `cues` theo thời gian tăng dần, con trỏ
`alignedIndex` chỉ **tiến, không lùi** — mốc canh đã gán cho 1 dòng thì dòng sau không được dùng lại (khớp
1-1 thật, không phải "gần nhất toàn cục"). Cửa sổ khớp giảm từ 3s → **1s** (review: giảm rủi ro khớp sai
dòng). Thống kê đổi từ **trung bình → trung vị** (ít nhạy với vài dòng lệch mạnh khi số dòng khớp được ít).

Test mới (`pipeline/qc-machine.test.ts`):
- "2 dòng gốc ghép thành 1 mốc canh (3 gốc vs 2 canh) → không khớp 1 mốc cho nhiều dòng, không báo lệch
  oan" — đúng ví dụ review (`[1,4,7]` vs `[1.1,7.2]`): dòng 4.0 không khớp được dòng nào (ngoài cửa sổ 1s
  của chính nó), bị bỏ qua — không "mượn" mốc đã dùng cho dòng 1.0 → trung vị 2 dòng khớp được (0.1, 0.2) =
  0.15s, dưới ngưỡng, không báo.
- "lệch hằng số thật 0.8 giây trên mọi dòng (vẫn trong cửa sổ 1s) → báo đúng" — `[1,4,7]` vs
  `[1.8,4.8,7.8]`, khớp đủ 3/3, trung vị 0.8s > ngưỡng 0.5s → báo.
- Cập nhật lại 2 test cũ theo cửa sổ 1s (trước ghi "cửa sổ 3s").

### Minor: anchor true-peak regex vào heading "True peak:"
`parseTruePeak` trước quét `Peak:\s*dB(TP|FS)` trên TOÀN log — có thể bắt nhầm một dòng `Peak:` ở mục khác
(không phải true peak) nếu log có format khác hoặc nhiều mục cùng tên. Sửa: `log.split(/True peak:/)`, chỉ
tìm `Peak:` trong đoạn SAU heading cuối cùng (ứng với `ebur128` in nhiều `Summary` khi luồng âm reconfigure
giữa video — lấy bản tóm tắt cuối, giống cách `parseIntegratedLufs` đã lấy `I:` cuối). Test mới: `Peak:` ở
mục "Loudness range" (không có heading "True peak:" phía trước nó) → không bị bắt nhầm, trả `null`.

### NEW: true peak +0.2 dBTP thật trên video đã đăng → thêm trần đỉnh thực ở bước trộn tiếng cuối
Lần chạy máy thật ở round trước phát hiện: `historyAudioArgs` (kênh lịch sử) chặn đỉnh ở bước cuối bằng
`alimiter=limit=0.95` — chặn đỉnh theo **mẫu** (sample peak, ~-0,45 dBFS), không chặn đỉnh **thực**
(true peak, nội suy giữa 2 mẫu) nên true peak thật vẫn vượt -1 dBTP (+0,2 dBTP đo được) → **mọi video lịch
sử sẽ trượt `machineQc`** nếu không sửa. `pipeline/still.ts` (kênh chuyện đời, `episodeAudioGraph`) có cùng
vấn đề ở `alimiter=limit=0.9`; comment sẵn trong file (dòng 43-44, đo bằng `scripts/sfx-measure.mjs --mix`)
đã từng ghi nhận true peak vượt 0 dBFS dù có `alimiter=0.9` khi SFX_GAIN cao — cùng nguyên nhân.

Sửa: thêm hằng `TRUE_PEAK_SAFE_LIMIT = 0.84` (≈ -1,5 dBFS mẫu, chừa dư cho nội suy inter-sample) ở cả 2 file:
- `pipeline/history-audio.ts`: `alimiter=limit=${TRUE_PEAK_SAFE_LIMIT}:level=false` ở dòng trộn cuối
  (`historyAudioArgs`).
- `pipeline/still.ts`: cùng mức, cùng `level=false`, ở `episodeAudioGraph` (được `episodeMuxArgs` gọi).

`level=false`: `alimiter` mặc định `level=true` tự bù tăng mức ra để áp sát trần sau khi giảm đỉnh — review
yêu cầu giữ mức giọng không đổi, nên tắt bù để không vô tình đổi loudness cảm nhận của giọng đọc đã cân ở
bước trước (`volume=${voiceGain}dB` / `loudnorm`).

**Verify (theo đúng yêu cầu — không có track gốc tách riêng để dựng lại từ đầu, dùng audio đã trộn của mẫu
5 phút làm phép đo đại diện cho việc hạ trần đỉnh):**
```
ffmpeg -i .render/qc-sample.mp4 -vn -af "alimiter=limit=0.84:level=false,ebur128=peak=true:framelog=quiet" -f null -
→ True peak: -1.5 dBFS (cả 2 đoạn Summary — trước đó không qua alimiter 0.84 là +0.2 dBTP)
```
`-1.5 ≤ -1 dBTP` → đạt ngưỡng `machineQc`. Giới hạn của phép verify này: đây là audio ĐÃ trộn xong (qua
`alimiter=0.95` cũ) rồi áp thêm `alimiter=0.84` lên trên — không phải dựng lại từ đầu bằng
`historyAudioArgs` thật (không có voice/music/drum/shout gốc của video này để chạy lại toàn bộ graph). Kết
quả chỉ xác nhận: hạ trần mẫu xuống 0,84 đủ để đỉnh thực về dưới -1 dBTP trên NGUỒN ÂM TƯƠNG TỰ — không
chứng minh tuyệt đối cho mọi video (phụ thuộc phân phối năng lượng cụ thể), nhưng cùng cỡ margin
(0,95→+0,2dBTP; 0,84→-1,5dBTP, dư ~1,2dB) nên đủ an toàn theo spec.

### Chưa sửa (ngoài phạm vi được giao, nêu để theo dõi)
`pipeline/history-coldopen.ts:40` (mở đầu trailer) và `pipeline/sfx.ts:131` (mix hiệu ứng clip động) cũng
dùng `alimiter=limit=0.95` — CÓ THỂ có cùng rủi ro true peak nếu đoạn đó là audio cuối cùng không qua bước
trộn chính. Ruling chỉ nêu `history-audio.ts` và `still.ts`; không đụng 2 file này (tránh mở rộng ngoài
phạm vi được giao) — nêu ở đây để reviewer quyết có cần vòng sửa tiếp theo hay không.

### Re-run sau fix
```
node node_modules/vitest/vitest.mjs run pipeline/qc-machine.test.ts pipeline/history-render.test.ts pipeline/qc.test.ts pipeline/history-audio.test.ts pipeline/still.test.ts pipeline/sfx.test.ts
→ 6 file, 126 test PASS
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "qc-machine|qc\.ts|history-render|history-audio|still\.ts|still\.test" → rỗng
node node_modules/eslint/bin/eslint.js pipeline/qc-machine.ts pipeline/qc-machine.test.ts pipeline/history-audio.ts pipeline/history-audio.test.ts pipeline/still.ts pipeline/still.test.ts → rỗng (sạch)
bash clean-scan.sh --branch → 0 blocking · 3 cảnh báo:
  - buildHistoryVideo dòng 477, joinWithTransitions (history-transitions.ts) — có sẵn/agent Task 9, không đổi trong diff của tôi.
  - MAGIC-NUMBER "3" ở history-audio.ts:111 và still.ts:184 — cả 2 là ternary `beats.length ? 3 : 2` /
    `o.sfx ? 3 : 2` ĐÃ CÓ TỪ TRƯỚC (đếm số input amix theo nhánh có/không thêm track) — bị gắn cờ vì dòng đó
    nằm trong diff (tôi chỉ đổi phần alimiter trên CÙNG dòng). Không đổi logic số input hiện có — để tránh
    mở rộng ngoài phạm vi sửa true-peak của round này; nêu lại nếu reviewer muốn tách hằng số riêng.
```
Chỉ `git add pipeline/history-audio.ts pipeline/history-audio.test.ts pipeline/qc-machine.ts
pipeline/qc-machine.test.ts pipeline/still.ts pipeline/still.test.ts` (đúng 6 file sửa round này), không
đụng file của agent khác (Task 9 đang sửa song song).

---

## Fix round 3 (review trên c0cf967)
Commit: `624865f fix(qc): round 3 — chặn true peak ở mở đầu trailer, hằng số chung, dò lệch phụ đề hằng số lớn`

### 4. Mở đầu trailer (cold open) cũng cần chặn true peak — hằng số chung 1 module
Review chỉ ra: `history-render.ts` nối mở đầu trailer vào video chính bằng `joinWithTransitions` (copy
concat, không re-encode/re-mix âm) — audio của đoạn mở đầu ĐI THẲNG vào file release, nên đỉnh âm của riêng
nó cũng tính vào true peak của cả file. `history-coldopen.ts` (dòng ~40 cũ) chặn đỉnh bằng
`alimiter=limit=0.95` (mặc định `level=true`) cộng 6 nhịp trống dồn mở đầu (`OPENING_DRUMS`, luôn có ở mọi
video vì bắt đầu từ giây 0) ở `volume=1.4` — đủ để vượt -1 dBTP ngay ở đoạn mở đầu. Vì mọi video lịch sử đều
có đoạn mở đầu này, **nếu không sửa thì mọi video sẽ trượt `machineQc`** cho dù phần `history-audio.ts` đã
sửa ở round 2.

Sửa:
- Tạo `pipeline/audio-limits.ts` — `TRUE_PEAK_SAFE_LIMIT` giờ ở ĐÚNG 1 nơi, 3 file cùng import
  (`history-audio.ts`, `still.ts`, `history-coldopen.ts`) thay vì mỗi file giữ 1 hằng số riêng cùng giá trị
  (DUP tránh được, review round 1/2 từng để mỗi file 1 bản).
- `history-coldopen.ts`: tách hàm thuần `coldOpenAudioGraph(beats: number[]): string` (chuỗi filter trộn
  trống dồn + chặn đỉnh) ra khỏi `renderColdOpen` — theo đúng mẫu `episodeAudioGraph`/`episodeMuxArgs` đã có
  trong `still.ts` (tách phần dựng chuỗi filter thuần ra khỏi phần I/O để test không cần ffmpeg thật cho
  phần logic chuỗi). Đổi `alimiter=limit=0.95` → `alimiter=limit=${TRUE_PEAK_SAFE_LIMIT}:level=false`.

Test:
- Unit (thuần): `coldOpenAudioGraph([0, 0.5, 1.2])` chứa đúng `alimiter=limit=0.84:level=false` và
  `amix=inputs=3`.
- Tích hợp (ffmpeg thật, `pipeline/history-coldopen.test.ts`): dựng `renderColdOpen` từ 2 cảnh màu tổng hợp
  (`lavfi color=...`, giống mẫu đã có ở `history-transitions.test.ts`) — không cần cảnh giao chiến, vì
  `OPENING_DRUMS` (`src/lib/crew/history-defaults.ts`) luôn cho ≥ 1 nhịp trống từ giây 0 bất kể shots. Đo
  đỉnh âm thực bằng `ffmpegLog(["-af", "ebur128=peak=true:framelog=quiet", ...])` +
  `parseTruePeak` (tái dùng từ `qc-machine.ts`, không viết lại parser). Chạy thật (ngoài bài test, để lấy số
  cho báo cáo): **true peak -1,5 dBTP** (dưới ngưỡng -1 dBTP) — khớp đúng kỳ vọng.

### Minor: dò lệch phụ đề hằng số LỚN HƠN cửa sổ khớp hẹp
Trước fix: lệch hằng số thật (ví dụ giọng đọc trôi nguyên khối 2s do canh WhisperX lệch mốc 0) mà lớn hơn
cửa sổ khớp hẹp (1s, round 2) sẽ khớp được dưới 50% dòng ở cửa sổ hẹp → bị bỏ qua, coi như "chưa đủ tin" dù
đây là lệch THẬT có hệ thống, không phải dữ liệu thưa/nhiễu. Chọn giải pháp "tốt hơn" theo review (dò được,
không chỉ ghim comment): `subtitleDriftProblem` giờ thử cửa sổ hẹp (`SUBTITLE_MATCH_WINDOW_SECONDS = 1`)
trước; khớp dưới 50% số dòng thì thử lại với cửa sổ rộng `SUBTITLE_MATCH_WINDOW_WIDE_SECONDS = 5`; vẫn dưới
50% ở cửa sổ rộng mới thật sự bỏ qua. `matchedSubtitleDrifts` nhận `windowSeconds` làm tham số để dùng lại
cho cả 2 lượt (không lặp code).

Test: cues `[1, 21, 41]` vs aligned `[3, 23, 43]` (lệch hằng số +2s, cách nhau 20s để cửa sổ hẹp 1s không vô
tình khớp nhầm sang dòng lân cận — đã thử số liệu đầu [1,4,7] vs [3,6,9] cách nhau 3s, phát hiện cửa sổ hẹp
VÔ TÌNH khớp được 2/3 dòng sai cặp do khoảng cách giữa các dòng gần bằng 2× cửa sổ, qua ngưỡng 50% nên không
rơi vào nhánh thử lại — đổi khoảng cách giữa các dòng xa hơn windowSeconds×2 để tránh cộng hưởng giả này)
→ cửa sổ hẹp khớp 0/3, thử lại cửa sổ rộng khớp 3/3, trung vị 2.00s → báo đúng.

### Re-run sau fix
```
node node_modules/vitest/vitest.mjs run pipeline/qc-machine.test.ts pipeline/history-render.test.ts pipeline/qc.test.ts pipeline/history-audio.test.ts pipeline/still.test.ts pipeline/sfx.test.ts pipeline/history-coldopen.test.ts
→ 7 file, 134 test PASS
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "qc-machine|qc\.ts|history-render|history-audio|history-coldopen|still\.ts|still\.test|audio-limits" → rỗng
node node_modules/eslint/bin/eslint.js pipeline/qc-machine.ts pipeline/qc-machine.test.ts pipeline/history-audio.ts pipeline/history-audio.test.ts pipeline/still.ts pipeline/still.test.ts pipeline/history-coldopen.ts pipeline/history-coldopen.test.ts pipeline/audio-limits.ts → rỗng (sạch)
bash clean-scan.sh --branch → 0 blocking · 3 cảnh báo, không đổi so với round 2 (buildHistoryVideo/
  joinWithTransitions có sẵn/agent khác; MAGIC-NUMBER "3" ở dòng ternary amix inputs có từ trước, không phải
  do round này — xem giải trình ở fix round 2).
```
Chỉ `git add pipeline/audio-limits.ts pipeline/history-audio.ts pipeline/history-audio.test.ts
pipeline/history-coldopen.ts pipeline/history-coldopen.test.ts pipeline/qc-machine.ts
pipeline/qc-machine.test.ts pipeline/still.ts pipeline/still.test.ts` (đúng các file sửa round này), không
đụng file của agent khác (Task 10 đang sửa song song).

### Chưa sửa (nhắc lại từ round 2, vẫn ngoài phạm vi được giao)
`pipeline/sfx.ts:131` (mix hiệu ứng clip động, kênh chuyện đời) vẫn dùng `alimiter=limit=0.95` riêng, KHÔNG
dùng `audio-limits.ts`. Review round 3 chỉ nêu đích danh `history-audio.ts`/`still.ts`/`history-coldopen.ts`
— 3 file đó giờ đã dùng chung `TRUE_PEAK_SAFE_LIMIT`. `sfx.ts` trộn hiệu ứng TRƯỚC khi vào `episodeAudioGraph`
(không phải bước cuối ra file release), nên rủi ro true-peak của riêng nó thấp hơn, nhưng nếu muốn soát hết
thì đây là file còn lại cần xem.
