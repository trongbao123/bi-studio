# Báo cáo HISTORY-FEWER-IMAGES

Branch: `feat-HISTORY-FEWER-IMAGES` · worktree: `C:/Users/admin/ma-ton-studio-feat-HISTORY-FEWER-IMAGES`
Design brief: `.devkit/design/HISTORY-FEWER-IMAGES.md` (AC-2 đã sửa trong lúc build theo yêu cầu đổi của chủ kênh, rồi sửa tiếp ở review vòng 1 và vòng 2 — xem các mục dưới).

## Vòng sửa review 2 (re-check: blocked → 1 major mới + 2 minor)

Review evidence: `.devkit/reviews/HISTORY-FEWER-IMAGES.md` (mục "Re-check ..."). Diff: `.devkit/reports/review-fewer-images-fix2.diff`. Commit: xem cuối báo cáo.

**Major mới — `history-render.ts:175/192` findArt và drawArt dùng CHUNG `art/<khoá>/art.json` → mất cờ `transientFailure` khi Commons lỗi tạm thời.**
Kịch bản lỗi reviewer nêu: Commons lỗi tạm thời ở cảnh A (khoá K) → `findArtCached` ném (không ghi); `drawArtCached` vẽ AI rồi `writeArtCache` vào CÙNG `art/K/art.json`. Cảnh B cùng khoá (hoặc lượt sau): `findArtCached` đọc TRÚNG sidecar đó → trả về ảnh AI NHƯ THỂ Commons tìm được (không ném) → `findArtOrTransient` báo `transientFailure=false` → `scene.json` bị CẤT VĨNH VIỄN với ảnh AI, Commons không bao giờ được thử lại — phá hợp đồng HISTORY-MULTIPASS round 3.
Sửa: `pipeline/history-art-sidecar.ts` thêm `ArtCacheSource = "found" | "drawn"`, `readArtCache(artDir, source)`/`writeArtCache(artDir, source, images)` — MỖI NGUỒN một file (`art-found.json` chỉ `findArtCached` đọc/ghi, `art-drawn.json` chỉ `drawArtCached` đọc/ghi); `history-render.ts` gọi đúng `source` tương ứng. Commons lỗi tạm thời không còn đường nào đọc trúng sidecar "drawn" — `findArtCached` vẫn ném thật mỗi lần cho tới khi Commons thành công, giữ đúng cờ `transientFailure`.
Test (đúng yêu cầu "find ném → draw ghi → realRenderers mới find vẫn gọi pickArtwork và cảnh vẫn transient"): `pipeline/history-render.test.ts` — mô phỏng Commons 503 ở cảnh 1 (lượt 1, `used1.transientFailure === true`, AI vẽ 1 lần), rồi Commons 503 LẦN NỮA ở cảnh 2 (lượt SAU, `realRenderers` MỚI — process khác, cùng dir/khoá): xác nhận `pickArtwork` bị gọi LẠI (`toHaveBeenCalledTimes(1)` sau khi `mockClear`, không phải 0), `used2.transientFailure === true`, và ảnh AI vẫn dùng chung file với lượt 1 (AC-1 không bị phá). `pipeline/history-art-sidecar.test.ts` thêm test "found"/"drawn" độc lập (ghi một bên không lộ sang bên kia).

**Minor 1 — TSDoc `lockStillArtGroups` (history-art-cache.ts:76) nói sai: "phần đầu giữ máy quay AI" nhưng code ép `hold` cho CẢ phần đầu.**
Sửa TSDoc: mọi shot trong nhóm (kể cả phần đầu) đều bị ép camera đứng yên; CHỈ transitionIn của phần đầu (chuyển cảnh VÀO nhóm) được giữ nguyên AI chọn, chuyển cảnh GIỮA các phần cùng khoá mới bị ép cắt thẳng. Không đổi code (code đã đúng từ vòng 1), chỉ sửa doc.

**Minor 2 — `patchEdl` (vòng sửa QC, `pipeline/crew/revision.ts:479`) chạy SAU `lockStillArtGroups`, có thể đặt lại push_in/pan_right cho một phần trong nhóm.**
Thêm `lockStillArt: (edl: Edl) => Edl` vào `RunQcAndReviseDeps` (`pipeline/crew/revision.ts`), mặc định identity (`DEFAULT_DEPS`) — chuyện đời/bên gọi chưa cần chính sách này không bị ảnh hưởng. Trong vòng lặp vá: `edl = deps.lockStillArt(patched.edl)` TRƯỚC khi `o.rerender(affectedIds, edl)`, để Film Editor AI vừa vá KHÔNG lộ zoom/pan ra pixel đã render. Wire ở `pipeline/history-revision.ts` (`assembleHistoryVideo`, vòng sửa QC tự động của `historyauto`): `deps: { ..., lockStillArt: (edl) => lockStillArtGroups({ edl, shots }) }` — dùng `shots: Shot[]` RENDER THỜI GIAN THỰC (có artQuery/artPrompt) đang có sẵn trong scope, KHÁC `directorShots: DirectorShot[]` (không có artQuery/artPrompt, không đủ để tính `artCacheKey`).
- ĐÃ KIỂM `pipeline/manual-history-render.ts` (vòng sửa QC của "Xưởng xuất video" — chủ kênh tự sửa tay): gọi `runQcAndRevise({ ..., manualReview: "whole" })`. Đọc lại `runQcAndRevise` (`crew/revision.ts`): nhánh `if (o.manualReview) { decision = ...; break; }` LUÔN break NGAY SAU vòng QC đầu, TRƯỚC khi vào đoạn `patchEdl`/`lockStillArt` — đường `patchEdl` không bao giờ chạy ở flow này. Wire `lockStillArt` ở đây sẽ là code chết, nên KHÔNG sửa file này (không đổi gì, không liệt vào Scope).
Test: `pipeline/crew/revision.test.ts` — test mới xác nhận `lockStillArt` được gọi ĐÚNG MỘT LẦN với `patched.edl`, và `rerender` nhận ĐÚNG kết quả của `lockStillArt` (không phải `patched.edl` gốc) khi hai giá trị khác nhau (reference khác). 20 fixture `deps: RunQcAndReviseDeps` có sẵn trong file test được thêm `lockStillArt: (edl) => edl` (giữ hành vi `toBe` identity như cũ, không đổi kỳ vọng các test đó).

### Test/kiểm lại sau vòng sửa 2

```
node node_modules/vitest/vitest.mjs run pipeline/ src/lib/story/
  → 120 file, 1228 test — TẤT CẢ PASS (life-revision.test.ts flaky ở vòng 1 không xuất hiện lần chạy này).

npx tsc --noEmit -p .
  → 0 lỗi (đã thêm `lockStillArt` vào 20 fixture `RunQcAndReviseDeps` trong revision.test.ts để qua type-check).

npx eslint pipeline/history-art-cache.ts pipeline/history-art-cache.test.ts pipeline/history-art-sidecar.ts \
  pipeline/history-art-sidecar.test.ts pipeline/history-render.ts pipeline/history-render.test.ts \
  pipeline/history-revision.ts pipeline/crew/revision.ts pipeline/crew/revision.test.ts pipeline/manual-history-render.ts
  → (không output = sạch)
```

clean-scan.sh --branch:
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ acbd8e4 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

---

## Vòng sửa review 1 (verdict: blocked → sửa 3 major + 4 minor)

Review evidence: `.devkit/reviews/HISTORY-FEWER-IMAGES.md`. Diff đầy đủ của vòng sửa: `.devkit/reports/review-fewer-images-fix1.diff`. Commit: xem cuối báo cáo.

**Major 1 — AC-2 không có hiệu lực ở chỗ quyết camera THẬT (`pipeline/scene-grade.ts:87 styleOverrideFor`).**
`styleOverrideFor` luôn lấy camera cảnh "art" từ `Edl` (Film Editor AI chọn riêng cho từng shot), không từ `shot.camera` — sửa ở `splitLong` (storyboard.ts) chỉ có hiệu lực khi Film Editor hỏng (dùng `defaultEdl`). Sửa: thêm `lockStillArtGroups({ edl, shots })` (`pipeline/history-art-cache.ts`, mới) — ép camera `hold` (hằng `CAMERA_ZOOM_HOLD`, export mới từ `src/lib/crew/edl.ts`) VÀ chuyển cảnh cắt thẳng (`type: "cut"`) cho mọi shot thuộc một nhóm ≥2 shot liên tiếp cùng khoá `artCacheKey` — bất kể AI Film Editor chọn gì. Gọi ngay sau `refineEdlForRetention`, TRƯỚC `renderAllScenes` (`pipeline/history-render.ts`), nên `styles = styleOverridesFor(edl, ...)` đọc đúng camera đã ép; `edl.json` ghi ra đĩa cũng phản ánh đúng (AC-5, Analyst đọc lại không lệch với video thật). Phần ĐẦU mỗi nhóm giữ camera/chuyển cảnh AI chọn (cách VÀO một tranh mới không đổi) — chỉ phần SAU cùng khoá bị ép. Test ở MỨC FILTER FFMPEG THẬT (không chỉ so chuỗi `camera.move`): `pipeline/history-art-cache.test.ts` dựng `Edl` giả lập Film Editor AI cho 4 phần của một tranh 4 camera khác nhau, chạy qua `cameraFilter` (scene-grade.ts) thật, assert cả 4 filter string GIỐNG NHAU và không chứa `on/` (biểu thức pan).
- Zoom nhẹ (≤1.05) cho cảnh tranh NÓI CHUNG (không riêng phần bị chia) — reviewer gợi ý "nếu có chỗ hợp lý, nếu đụng sâu thì ghi báo cáo": ĐÃ ĐÁNH GIÁ, KHÔNG LÀM. `CHANNEL_STYLE["lich-su"].maxZoom` (1.12) và `CAMERA_ZOOM_PUSH`/`CAMERA_ZOOM_PAN` (`src/lib/crew/edl.ts`) là hằng số CHUNG cho mọi cảnh "art" (cả cảnh KHÔNG bị `splitLong` chia) và được nhiều test khác (`edl.test.ts`, `channel-style` liên quan, `history-transitions.test.ts`) assert đúng giá trị hiện tại — đụng sâu, ngoài phạm vi 3 major được giao, để task riêng nếu chủ kênh muốn bỏ hẳn zoom cho MỌI cảnh tranh.

**Major 2 — `pan` bị giật về mép trái mỗi phần (`storyboard.ts:144`, `on` reset mỗi `scene.mp4`).**
Sửa `stillCameraFor` (storyboard.ts): bỏ nhánh giữ "pan" của AC-2 bản trước — MỌI phần của cảnh tranh bị chia giờ LUÔN "hold", không còn ngoại lệ. Cập nhật test `storyboard.test.ts` (test "pan" đổi kỳ vọng từ "giữ pan" sang "đổi về hold", kèm giải thích `x='(iw-iw/zoom)*on/frames'` reset `on` mỗi file). `lockStillArtGroups` (Major 1) cũng ép "hold" tuyệt đối, không còn khái niệm "giữ pan" ở tầng EDL nữa — nhất quán hai tầng.

**Major 3 — cache chỉ sống 1 process, lượt sau vẽ đè `art/<khoá>/art-ai.jpg` (`history-render.ts:174`).**
Thêm `pipeline/history-art-sidecar.ts` (mới): `readArtCache(artDir)`/`writeArtCache(artDir, images)` — sidecar JSON `art.json` cạnh file ảnh trong `art/<khoá>/`, cùng nguyên tắc `readSceneResult` (history-scene-store.ts: JSON hỏng/thiếu field/file ảnh không còn tồn tại → coi như chưa có, KHÔNG ném). `findArtCached`/`drawArtCached` (`realRenderers`, history-render.ts) đọc sidecar TRƯỚC khi gọi `pickArtwork`/`drawImage` thật; ghi sidecar NGAY SAU khi thành công. Lỗi (Commons/AI sập, transient) ném TRƯỚC dòng ghi sidecar → không bị cất, lượt sau vẫn thử lại thật — đúng yêu cầu "cảnh transientFailure thì KHÔNG ghi sidecar". Áp CHUNG cho cả Commons (`findArtCached`) và AI vẽ (`drawArtCached`) vì cả hai dùng chung thư mục/khoá — sidecar chứa "kết quả cuối cùng cho khoá này" bất kể do Commons tìm ra hay AI vẽ ra, nên lần đọc sau không cần phân biệt nguồn. Test: `pipeline/history-art-sidecar.test.ts` (đọc/ghi/JSON hỏng/thiếu field/file đã xoá) + `pipeline/history-render.test.ts` (mô phỏng "lượt 2 là process mới" bằng cách gọi `realRenderers` lần thứ hai với `recorder`/`ctx` mới nhưng CÙNG `dir` video — xác nhận `drawImage` KHÔNG bị gọi lại, ảnh trả về giống lượt 1).
- Vòng sửa QC (minor-b dưới) đã tự đúng vì không cần sửa gì thêm (xem minor-b).

**Minor (a) — `artBreakdown` đếm theo CẢNH, thổi phồng "Vẽ N tranh".**
Thêm `uniqueArtImages` (`pipeline/history-art-cache.ts`, dedupe theo `file`, KHÔNG dùng `dedupeArtImages` có sẵn trong `history-meta.ts` vì hàm đó dedupe theo `title|url` — mọi ảnh AI vẽ đều có cùng `title:"Minh họa", url:""` nên sẽ gộp sai các ảnh AI KHÁC NHAU thành 1). `renderAllScenes` (history-render.ts) giờ gọi `artBreakdown(uniqueArtImages(images))`. Test: `pipeline/history-render.test.ts` — 2 cảnh "art" dùng chung 1 file (renderers override trả cùng `ArtImage`) → `image-artist` ghi "Vẽ 1 tranh", không phải "Vẽ 2 tranh"; `uniqueArtImages` cũng có unit test riêng trong `history-art-cache.test.ts`.

**Minor (b) — vòng sửa QC (`history-revision.ts:263 makeHistoryRedraw`) phải bỏ qua cache, vẽ lại thật.**
ĐÃ KIỂM, KHÔNG CẦN SỬA: `makeHistoryRedraw` gọi `renderers.drawArt({ shot: noted, ... })` với `noted.artPrompt` đã nối thêm `" (QC AI: <note>)"` — text này LUÔN KHÁC `artPrompt` gốc, nên `artCacheKey(noted)` (sha1 của artQuery+artPrompt) LUÔN LÀ KHOÁ KHÁC khoá gốc. `drawArtCached`/sidecar của khoá MỚI này chưa từng tồn tại (thư mục `art/<khoá-mới>/` chưa có) nên sẽ luôn vẽ lại thật, không đọc trúng cache/sidecar của khoá gốc. Không có đường nào để vòng sửa QC vô tình dùng lại ảnh cũ.

**Minor (c) — `storyboard.ts:92` prompt vẫn mời "push" cho cảnh tĩnh.**
Sửa dòng mô tả `"camera"` trong `storyboardPrompt`: đổi "cảnh tĩnh và cảnh thẻ chữ dùng hold hoặc push" → "art"/"card" (đứng yên, không có hành động) dùng "hold"; "push"/"pan" chỉ hợp cảnh có chuyển động thật ("map"/"terrain").

**Minor (d) — tham số `dir` thừa trong `SceneRenderers.findArt`/`drawArt` (`history-scene.ts:16-17`).**
GHI BÁO CÁO, KHÔNG SỬA: `realRenderers.findArt`/`drawArt` giờ bỏ qua `dir` (dùng `art/<khoá>/` thay vì thư mục cảnh), nhưng kiểu `SceneRenderers` (history-scene.ts) vẫn đòi `dir` vì `pickSceneRenderer`/`artFor`/`findArtOrTransient` (cùng file) và TOÀN BỘ test renderers override trong `history-render.test.ts` (~15 chỗ) vẫn truyền `dir: sceneDir` qua tham số này theo đúng hợp đồng chung — xoá `dir` khỏi type sẽ phải sửa cả `history-scene.ts` (artFor/findArtOrTransient) và mọi call site/test renderers override, rủi ro/phạm vi vượt quá 1 vòng sửa review. Để task riêng nếu muốn dọn.

### Test/kiểm lại sau vòng sửa 1

```
node node_modules/vitest/vitest.mjs run pipeline/ src/lib/story/
  → 120 file, 1225 test — 1224/1225 pass; 1 fail KHÔNG LIÊN QUAN diff này: pipeline/life-revision.test.ts
    ("makeLifeRerender ... ghép ffmpeg thật") lỗi `EBUSY: resource busy or locked, unlink round0-voice.wav` —
    đua file tạm Windows khi nhiều worker vitest chạy song song; chạy riêng file đó PASS cả 20 test
    (`node node_modules/vitest/vitest.mjs run pipeline/life-revision.test.ts` → 20 passed), xác nhận flaky môi
    trường Windows, không phải do diff (file này không nằm trong Scope, không đụng `pipeline/life-revision.ts`).

npx tsc --noEmit -p .
  → 0 lỗi

npx eslint pipeline/history-art-cache.ts pipeline/history-art-cache.test.ts pipeline/history-art-sidecar.ts \
  pipeline/history-art-sidecar.test.ts pipeline/history-render.ts pipeline/history-render.test.ts \
  pipeline/history-scene-store.ts src/lib/crew/edl.ts src/lib/story/storyboard.ts src/lib/story/storyboard.test.ts
  → (không output = sạch)
```

clean-scan.sh --branch (sau khi đổi tên `edlWithAiCameraPerShot` → `fakeFilmEditorEdl` vì NAME-WITH cảnh báo):
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ acbd8e4 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

---

## Báo cáo build ban đầu (trước review)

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
