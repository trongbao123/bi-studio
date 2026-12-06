# Báo cáo HISTORY-FEWER-IMAGES

Branch: `feat-HISTORY-FEWER-IMAGES` · worktree: `C:/Users/admin/ma-ton-studio-feat-HISTORY-FEWER-IMAGES`
Design brief: `.devkit/design/HISTORY-FEWER-IMAGES.md` (AC-2 đã sửa trong lúc build theo yêu cầu đổi của chủ kênh — xem mục "Đổi AC-2 giữa lúc build" dưới đây).

## Tóm tắt

- **AC-1** — `pipeline/history-art-cache.ts` (mới): `artCacheKey(shot)` khoá sha1(artQuery+artPrompt) rút gọn 12 ký tự; `memoByKey(fn)` nhớ promise theo khoá (hai cảnh cùng nội dung tranh, kể cả chạy song song trong `pool`, chỉ gọi `fn` một lần; lỗi thì xoá khoá để thử lại). `realRenderers` (`pipeline/history-render.ts`) bọc `findArt`/`drawArt` bằng cache này, dùng thư mục CHUNG `<dir video>/art/<khoá>/` thay cho thư mục riêng của mỗi cảnh.
- **AC-2 (đã đổi giữa lúc build)** — `splitLong` (`src/lib/story/storyboard.ts`): các phần của MỘT cảnh tranh dài bị chia dùng CÙNG một máy quay đứng yên ("hold") hoặc lia chậm ("pan", giữ nguyên nếu đạo diễn đã chọn) — KHÔNG xoay vòng, KHÔNG có phần nào dùng "push" (đẩy ống kính = zoom). Cảnh không phải "art" (map/terrain/card) giữ máy quay gốc như cũ.
- **AC-3** — Prompt đạo diễn (`storyboardPrompt`, `src/lib/story/storyboard.ts`): cảnh "art" phủ 4–8 câu (~20–40 giây); cảnh map/terrain/card giữ 1–3 câu như cũ.
- **AC-4** — Log `⏱ Dựng …` (`renderAllScenes`, `pipeline/history-render.ts`) in thêm `· tranh duy nhất: N` (đếm theo `uniqueArtCount`, dedupe theo đường dẫn file ảnh).
- **AC-5** — Ghi công (`artCredits`) và scene-store cache không đổi hành vi: ảnh vẫn nằm trong `.render/history-<id>/` (chỉ đổi từ `scene-NNN/` sang `art/<khoá>/`) nên vẫn được cache cùng `.render` giữa các lượt (HISTORY-MULTIPASS); `readSceneResult` vẫn `stat()` đúng file ảnh mới ở đường dẫn mới. Đã sửa comment ở `history-scene-store.ts:157` cho khớp vị trí thư mục mới.

## File đã sửa/tạo

- `pipeline/history-art-cache.ts` (mới) — `artCacheKey`, `memoByKey`, `uniqueArtCount`: module thuần, test không cần ffmpeg/Commons/Codex.
- `pipeline/history-art-cache.test.ts` (mới) — test khoá nội dung, memo dùng chung/thử lại khi lỗi, đếm ảnh duy nhất.
- `pipeline/history-render.ts` — `realRenderers`: bọc `findArt`/`drawArt` bằng cache theo khoá, dùng thư mục `art/<khoá>/`; `renderAllScenes`: log thêm số ảnh tranh duy nhất (AC-4).
- `pipeline/history-render.test.ts` — thêm describe "AC-1: realRenderers dùng chung ảnh theo nội dung tranh" (3 test) + assertion AC-4 trong test crew_jobs đã có; thêm mock `./scene-art` (`pickArtwork`) và `./images` (`drawImage`) cho test này.
- `pipeline/history-scene-store.ts` — sửa comment (dòng ~157) cho khớp thư mục ảnh mới (`art/<khoá>/` thay vì thư mục cảnh) — KHÔNG đổi logic.
- `src/lib/story/storyboard.ts` — `storyboardPrompt`: tách quy tắc số câu theo loại cảnh (art 4–8, còn lại 1–3); `splitLong` + `stillCameraFor` (mới): ép máy quay đứng yên/lia chậm cho mọi phần của cảnh tranh bị chia.
- `src/lib/story/storyboard.test.ts` — thêm test AC-3 (prompt) và AC-2 (máy quay các phần cảnh tranh dài, cảnh map không bị ảnh hưởng).
- `.devkit/design/HISTORY-FEWER-IMAGES.md` — sửa AC-2 theo yêu cầu đổi giữa lúc build (xem dưới).

## Đổi AC-2 giữa lúc build (chủ kênh chê zoom/rung nghiệp dư)

AC-2 gốc trong brief: "xoay vòng push → pan → hold" cho các phần `splitLong` chia từ một cảnh tranh dài. Chủ kênh phản hồi trong lúc build: xoay vòng này tạo cảm giác zoom + rung nghiệp dư. Đã đổi sang: MỌI phần dùng CÙNG một kiểu máy quay — giữ "pan" nếu đạo diễn chọn lia, còn lại (kể cả "push") đổi về "hold" đứng yên; không zoom, không đổi kiểu giữa các phần. Đã cập nhật `.devkit/design/HISTORY-FEWER-IMAGES.md` §AC-2 và `src/lib/story/storyboard.ts`/`storyboard.test.ts` theo đúng yêu cầu mới trước khi hoàn tất, không còn dấu vết code theo AC-2 cũ (xoay vòng) trong codebase hay test.

### Rà soát hiệu ứng rung/zoom áp lên cảnh tranh lịch sử (theo yêu cầu "ghi lại vị trí, chưa sửa")

Đã grep toàn repo `shake|jitter|rung|handheld|wobble`. Kết quả liên quan đến RUNG:
- `pipeline/still.ts` (hằng `ACTION_SHAKE_SECONDS`, `ACTION_SHAKE_PX`, dòng ~25–119): có hiệu ứng rung (`crop` lệch tâm theo sin, tắt dần) nhưng CHỈ áp khi cờ `o.action === true` — đây là renderer của pipeline khác (cảnh "đánh nhau" dùng chung cho các kênh khác, không phải `pipeline/scene-art.ts`/`renderArtScene` mà kênh lịch sử dùng cho cảnh "art"). Cảnh tranh lịch sử (`renderArtScene`, `pipeline/scene-art.ts`) dùng `cameraFilter`/`cameraFromShot` (`pipeline/scene-grade.ts`) — KHÔNG gọi `still.ts`, không có đường nào tới hiệu ứng rung này.
- `pipeline/scene-grade.ts` (`cameraFilter`, `CAMERA_PUSH`/`CAMERA_PAN`): đây là nơi DUY NHẤT máy quay của cảnh tranh lịch sử đi qua. `CAMERA_PUSH` (`zoomFrom: 1.03, zoomTo: 1.12`) chính là hiệu ứng "đẩy ống kính/zoom" mà chủ kênh chê — đã chặn ở `splitLong` (không phần nào của cảnh tranh dài còn nhận `camera: "push"` nữa). LƯU Ý CHƯA SỬA (ngoài scope AC-2, chỉ áp cho các phần `splitLong` chia): một cảnh tranh "art" NGẮN (≤6s, không bị `splitLong` chia) do đạo diễn chọn `camera: "push"` trong storyboard vẫn giữ zoom như cũ — nếu chủ kênh muốn bỏ hẳn zoom cho MỌI cảnh tranh (không riêng phần bị chia) thì cần task riêng sửa `cameraFromShot`/prompt đạo diễn.
- Film Editor AI (`runHistoryFilmEditor`, `pipeline/history-transitions.ts`) có thể override máy quay bằng EDL riêng (độc lập với `shot.camera`) — không thuộc scope task này, chưa rà.

## Test đã chạy

```
node node_modules/vitest/vitest.mjs run pipeline/ src/lib/story/
  → Test Files  119 passed (119)
  → Tests  1214 passed (1214)

npx tsc --noEmit -p .
  → 0 lỗi (đã chạy `npx next typegen` một lần trong worktree để sinh .next/types — worktree mới không có .next, lỗi PageProps/LayoutProps/RouteContext trước đó KHÔNG liên quan task này)

npx eslint pipeline/history-art-cache.ts pipeline/history-art-cache.test.ts pipeline/history-render.ts pipeline/history-render.test.ts pipeline/history-scene-store.ts src/lib/story/storyboard.ts src/lib/story/storyboard.test.ts
  → (không output = sạch)
```

## clean-scan.sh --branch (output thật)

Lần đầu (trước khi đặt tên kiểu cho tham số 2 trường):
```
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-render.ts:169 — Tham số của `<ẩn danh>` dùng kiểu object inline ẩn danh — đặt tên interface/type (typed parameter object) để reviewer và call site có chỗ tham chiếu
  pipeline\history-render.ts:174 — Tham số của `<ẩn danh>` dùng kiểu object inline ẩn danh — đặt tên interface/type (typed parameter object) để reviewer và call site có chỗ tham chiếu
Kết quả: 0 blocking · 1 cảnh báo
```
Đã sửa: thêm `ArtCacheJob` (`pipeline/history-art-cache.ts`) thay cho kiểu object inline `{ key: string; shot: Shot }` ở hai closure `findArtCached`/`drawArtCached`. Chạy lại:
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ acbd8e4 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

## Bằng chứng clean code (file:symbol)

- `pipeline/history-art-cache.ts:memoByKey` — input: `(job: T extends {key})`, output: `Promise<R>`; guard rõ (map `has`/`delete` trên lỗi); một trách nhiệm (nhớ theo khoá). Không nhận dependency qua tham số, không `await` ngoài việc gọi `fn` truyền vào — đúng vai module thuần.
- `pipeline/history-art-cache.ts:artCacheKey` — input: `Pick<Shot, "artQuery"|"artPrompt">`, output: `string`; thuần, không I/O.
- `pipeline/history-render.ts:realRenderers` (đoạn `findArtCached`/`drawArtCached`) — dùng `ArtCacheJob` (typed parameter object, không còn kiểu inline) đúng quy tắc 2+ tham số nghiệp vụ.
- Không có ternary lồng, không `await` trong file thuần (`history-art-cache.ts` không I/O gì ngoài closure người gọi truyền vào).

## Ước lượng số ảnh duy nhất trước/sau (PHÂN TÍCH, KHÔNG phải số đo trên video thật — không có fixture 62 phút narration thật để chạy toàn bộ `buildHistoryVideo`)

- Trước: ~333 ảnh AI/video (số đo thật từ run 47528017403, ghi trong brief §1) — mỗi cảnh "art" (1–3 câu, director chia theo nhịp nhanh) có thư mục/ảnh riêng, AC-1 chưa có nên không cảnh nào dùng chung.
- Sau (suy luận từ 2 thay đổi, chưa đo trên video thật):
  - AC-3 giảm số cảnh "art" do đạo diễn chia ≈ (1–3 câu/cảnh trước) → (4–8 câu/cảnh sau) ⇒ hệ số giảm thô ước lượng ~3× (trung bình 2 câu/cảnh trước, 6 câu/cảnh sau) ⇒ ~333/3 ≈ **111 cảnh "art" do đạo diễn chia**.
  - AC-1 (memo theo nội dung) chỉ giảm thêm khi hai cảnh "art" KHÁC nhau của đạo diễn tình cờ trùng artQuery+artPrompt (hiếm — đạo diễn thường viết khác nhau cho từng đoạn) — phần giảm chắc chắn hơn của AC-1 là các PHẦN do `splitLong` chia từ MỘT cảnh "art" dài (20–40s / 6s mỗi phần ⇒ 4–7 phần/cảnh) nay dùng chung 1 ảnh thay vì 4–7 ảnh — khoản này đã nằm trong số 111 ước lượng trên (mỗi cảnh đạo diễn dài giờ chỉ tốn 1 ảnh dù bị chia bao nhiêu phần render).
  - Kết quả ước lượng: **~111 ảnh tranh duy nhất/video** — dưới mục tiêu chủ kênh chốt (120–200), tức đạt mục tiêu "ít ảnh" (có thể còn dư biên để đạo diễn viết artPrompt chi tiết hơn mà vẫn trong khoảng mong muốn).

## Việc còn nợ / giả định

- Ước lượng số ảnh ở trên là suy luận toán học từ tỉ lệ câu/cảnh, KHÔNG phải số đo chạy thật trên một video lịch sử hoàn chỉnh (không có kịch bản + TTS + Commons/Grok thật trong phạm vi task này để chạy `buildHistoryVideo` end-to-end). Nên xác nhận lại bằng video thật đầu tiên sau khi merge.
- `cameraFromShot`/`CAMERA_PUSH` (`pipeline/scene-grade.ts`) vẫn còn áp zoom cho cảnh "art" NGẮN (không bị `splitLong` chia) nếu đạo diễn chọn `camera: "push"` trong storyboard — ngoài scope AC-2 (chỉ nói về "các phần do splitLong chia"); ghi nhận để chủ kênh quyết nếu muốn bỏ hẳn.
- Không đổi `pickSceneRenderer`/`artFor` (`pipeline/history-scene.ts`) như brief dự đoán — việc bọc cache ở tầng `realRenderers` là đủ, không cần đụng logic lùi cấp.
