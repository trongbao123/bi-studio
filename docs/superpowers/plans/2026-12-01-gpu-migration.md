# GPU migration — Kaggle chỉ tính, Actions điều phối, repo private

Tier Large · worktree `feat-gpu-migration` · 2026-12-01. Plan do dk-planner viết (đọc code thật), orchestrator ghi lại.
Mục tiêu: repo private (2.000 phút/tháng, runner 2 vCPU/7 GB) + GPU dựng nhanh hơn. 1 tài khoản Kaggle (30h GPU/tuần, 2 kernel GPU đồng thời, T4). Free tier.

## Số đo xuất phát (24/11–1/12)
~23.000 phút/tháng nếu toàn GitHub-hosted. 1 render 302': LLM 22' · VieNeu TTS CPU 60' · 713 cảnh (vẽ ảnh Codex xen ffmpeg zoompan+lanczos 2×+libx264) 135' · ~74' không log (crossfade/concat/pass cuối/fitForRelease/upload — đoán) · thumbnail 4'.
Lưu ý: 90' × 5 Mbps ≈ 3,4 GB > 1,9 GB → luôn rơi vào fitForRelease nén lại CPU (release.ts:158-169).

## Scope / Non-goals
Scope: VieNeu TTS lên Kaggle (đời + lịch sử); dựng video dài chuyện đời trên Kaggle GPU; helper kaggle.ts (gpu on/off, stream download, waitKernel); provider OpenRouter; đo phút; checklist private.
Non-goals: Short, cold-open, buildStillVideo, bản đồ/three.js lịch sử, parallax; không đưa secret/gọi API lên Kaggle; không xoay vòng tài khoản; không Oracle; không refactor renderVideo/i2v/terrain/zimage.

## Đặt từng khối
| Khối | Đặt ở | Lý do |
|---|---|---|
| LLM meta/SEO/cảnh | Actions/Mac | cần secret |
| VieNeu TTS | Kaggle GPU → dự phòng Kaggle CPU kernel → local | tính thuần; đẩy kernel trước bước LLM để chạy song song |
| Vẽ ảnh Codex | Actions/Mac | CODEX_AUTH_JSON ghi ngược refresh |
| Shot+crossfade+pass cuối | Kaggle T4: torch grid_sample tự sinh khung → ffmpeg (eq/vignette/ass) → h264_nvenc | zoompan không có bản CUDA |
| Trộn âm | Actions (~3', m4a ~110 MB) | tránh upload WAV ~1 GB |
| Upload/YouTube/Telegram, Short, thumbnail | Actions | secret / nhỏ |

Ước GPU: TTS 12–21' + dựng 17–37' ≈ 30–60'/video → 150–270'/tuần + phần i2v/zimage/terrain hiện có (U, chưa đo) ≤ 1.800.
Ước Actions sau P1+P2: 76–106' + X (chờ vẽ ảnh, 20–80') ≈ 100–185'/video → 1.500–2.800/tháng → CÓ THỂ VƯỢT, P3 đo, P4 đòn bẩy.

## Pha (mỗi pha rollback bằng biến repo)
- **P0 đo + spike**: log `⏱ <bước> <giây>` ở render.ts :555 crossfade, :566 concat, :612 pass cuối, :1500 fitForRelease/upload, :1526 publish; cộng dồn chờ vẽ ảnh trong draw() :518-528. `kaggle/spike/run.py` + `scripts/kaggle-spike.ts`: nvidia-smi/nproc/RAM, VieNeu cuda RTF, ffmpeg BtbN có h264_nvenc+ass, fps rawvideo→eq,vignette,ass→nvenc, fps torch grid_sample 1080p.
  Go/no-go: RTF ≥5× → TTS GPU, không thì kaggle-cpu; fps ≥120 giữ filter cuối CPU; không NVENC → ép T4 (machineShape) trước P2.
- **P5 OpenRouter (độc lập, merge sớm)**: routing.ts:5 ProviderId += "openrouter"; :19-34 PROVIDERS {id openrouter, env OPENROUTER_API_KEY, models [google/gemma-4-31b-it:free], brand gemini}; :36-43 DEFAULT_MODEL; :64 story chèn sau 2 route claude-cli; `src/lib/ai/openrouter.ts` (theo openai.ts, baseURL openrouter, chat.completions; 429 theo ngày → QuotaExhaustedError, 429 theo phút → chờ retry-after ≤10s thử 1 lần); index.ts:47; secret-keys.ts:11; env 2 workflow. Lưu ý ai_routing trong DB đè mặc định → thêm trên trang Cài đặt AI.
- **P1 TTS_HOST=kaggle**: `kaggle/vieneu/run.py` (VIENEU_DEVICE=cuda, hạ 48k→24k mono, results.json); `pipeline/tts-kaggle.ts` start/finish không ném lỗi, chỉ đẩy đoạn chưa cache, ghi file đúng tên `tts-<voice>-NNN.wav` + markTts → narrate() không đổi, đoạn thiếu đọc local; session `dir/kaggle-tts.json` để chạy lại dùng tiếp kernel. kaggle.ts: pushKernel gpu?, downloadTo stream, PUT timeout theo size, waitKernel, retry khi vướng giới hạn đồng thời. render.ts: export ttsChunks, ttsChunkFile, dời narratorEngines lên trước track.start("agent") để prefetch. history-render.ts:75 tương tự.
- **P2 RENDER_ENGINE=kaggle**: `pipeline/render-timeline.ts` thuần (khung cộng dồn, fadeIn=0 ở ranh nhóm 12, motion MOTIONS[(i*2+k)%6], ZOOM 0.06, easing cos) + test; `kaggle/render/run.py` (PIL chuẩn bị ảnh 2× → torch affine_grid/grid_sample bicubic + alpha crossfade → rawvideo pipe → ffmpeg postFilter → h264_nvenc vbr, bitrate shrinkBitrate → ≤1,9 GB, bỏ fitForRelease; `--local` chạy thử trên Mac); `pipeline/render-kaggle.ts`; nhánh mới trong buildVideo khi RENDER_ENGINE=kaggle && !PARALLAX && !clips && seconds ≥300: vẽ hết ảnh trước → trộn âm → renderOnKaggle. Lỗi: self-hosted/RENDER_FALLBACK=local → đường cũ; GitHub runner → QuotaExhaustedError → video về queued (cache giữ ảnh+giọng).
- **P3**: env TTS_HOST/RENDER_ENGINE trong workflow; depth cache chỉ khi PARALLAX=1; đo 7 ngày bằng gh api run_duration_ms, mục tiêu ≤1.600/tháng; hạ timeout 355→180.
- **P4 (chỉ khi vượt)**: IMAGE_PARALLEL 4→8; Short+thumbnail song song khi chờ kernel; RUNNER_LABEL=Mac khi Mac bật; async callback Kaggle → Vercel → dispatch (ADR riêng).
- **P6 private**: checklist dưới.

## Verification
P0 bảng ⏱ + số spike. P1: vitest; 1 video thật, "TTS Kaggle: N/N", narration lệch ≤1% so local, nghe 3 điểm, phút Actions giảm ~55–60'. P2: vitest timeline; `--local` 8 shot SSIM ≥0,90 so buildVideo + mắt; 1 video thật ≤1,9 GB, lệch ≤1,5 s, phụ đề khớp 3 mốc. P3: ngoại suy ≤1.600. P5: tắt Claude ở 1 bộ thử → chương viết bằng gemma free; mock 429. Mỗi pha: lint + tsc + vitest toàn bộ.
Vùng rủi ro review: công thức zoompan↔grid_sample, rgb24→yuv420p tv range, làm tròn khung, đường dẫn ass/fontsdir trong kernel, dời narratorEngines.

## Edge cases
2 kernel GPU đồng thời (RENDER_PARALLEL=2 + i2v/zimage/terrain) → retry 3×2' rồi fallback/queued; kiểm fetchKaggleGpuQuota trước push (<1,5× ước thì không đẩy); huỷ job khi kernel chạy → session file, không đẩy lại (tránh đốt GPU 2 lần); kernel TTS chết dở → lấy đoạn đã xong; file 1,9 GB tải stream; tên file dataset theo chỉ số (giọng có dấu chỉ trong JSON); ~700 shot làm tròn khung → cộng dồn; P100 không NVENC → libx264; dataset private, không token.

## Decisions (ADR đề xuất: "Offload tính toán sang Kaggle, Kaggle không giữ secret")
1. Kaggle chỉ tính (script qua kernels/push, dữ liệu qua dataset private) — loại phương án chạy cả pipeline trên Kaggle bằng Secrets.
2. Renderer torch+NVENC thay vì ffmpeg CPU trên Kaggle (zoompan CPU-only → ~150' GPU/video).
3. TTS prefetch ghi vào chỗ cache, không thêm engine mới.
4. Đồng bộ trước, async sau (P4).
5. Kaggle lỗi trên GitHub runner → video về queued (2 vCPU dựng 90' ~400' > timeout).
6. Trộn âm ở Actions. 7. Mã hoá theo shrinkBitrate. 8. Tái dùng QuotaExhaustedError cho "chờ lượt sau".

## Thứ tự ship
P0 → P5 → P1 → P2 → P3 → (P4) → P6.

## P6 checklist private
1. P3 ≤1.600/tháng. 2. Vercel deploy bằng CLI (không nối git) → không phụ thuộc visibility; thử 1 deploy. 3. GH_TOKEN Vercel: fine-grained PAT contents:read + actions:write; kiểm /api/videos/[id]/[file], cron dispatch daily, dispatchCommand. 4. `gh secret list` sau khi đổi. 5. runner Mac đăng ký lại nếu cần. 6. artifact 500 MB / cache 10 GB (.render lớn). 7. grep releases/download|raw.githubusercontent của repo mình. 8. kernel không clone repo. 9. chạy thử 1 daily + 1 render, theo dõi billing 3 ngày.

## Câu hỏi mở
1. Trong 135' dựng cảnh bao nhiêu là chờ Codex? (P0) 2. VieNeu cuda trên Kaggle RTF? (spike) 3. T4 hay P100, NVENC, nproc, machineShape? (spike) 4. Phút GPU i2v/zimage/terrain/tuần? (ai_usage) 5. makeShort chuyện đời? (memory: tắt hết 1/12) 6. Kaggle lỗi → chờ daily sau ≤12h? 7. Lịch bật Mac? 8. Vercel: deploy CLI tài khoản cá nhân.

## Kết quả P0 (spike Kaggle thật, 1/12/2026 — `kaggle/spike/run.py`, 2 lượt)
| Mục | Số đo |
|---|---|
| Phần cứng | 2× Tesla T4 (15 GB), nproc 4, RAM 31,3 GB, Python 3.13, torch 2.11+cu130 (không có P100) |
| VieNeu 3.8.5 cuda | RTF **6,94–6,97×** thời gian thực; nạp model 36–42 s; 4.000 ký tự → 312 s âm thanh trong 45 s |
| VieNeu 3.8.5 cpu (Kaggle) | RTF 0,87–0,94×; nạp 11–24 s |
| ffmpeg BtbN n8.1 | có h264_nvenc, ass, eq, vignette (bản n7.1 đã bị gỡ khỏi "latest" → ghim nhánh n8.1) |
| Cấp nạp khung (rawvideo → null) | 187 fps |
| Pass cuối eq+vignette+ass → h264_nvenc | **55,4 fps** (3.000 khung 1080p30 trong 54 s) |
| Pass cuối eq+vignette+ass → libx264 veryfast | 38,6 fps |
| h264_nvenc không lọc | 112,4 fps |
| torch grid_sample bicubic 1080p (từ nguồn 2×) | fp32 273 fps (GPU) / 194 fps (kèm đọc về CPU); fp16 206 / 165 fps |

Nhận xét:
- **TTS GPU: GO.** 90 phút âm thanh ≈ 13 phút đọc + ~4 phút cài gói/nạp model ≈ 17–18 phút GPU (ước trong plan 12–21').
- **Pass cuối là cổ chai của P2, không phải NVENC.** 55 fps chủ yếu do các bộ lọc CPU (eq/vignette/ass) chạy trên 4 nhân; NVENC trần (112 fps) và grid_sample (≥165 fps) còn dư. Video 90' = 162.000 khung → ~49' chỉ riêng pass cuối ở 55 fps, tức xấp xỉ mức plan đã ước cho cả bước dựng (17–37'). P2 phải gộp eq/vignette vào torch (cùng lượt grid_sample) hoặc đốt phụ đề/ass trên khung đã ở GPU, không để ffmpeg lọc CPU từng khung.
- CPU Kaggle (0,87×) ngang CPU runner nên `kaggle-cpu` chỉ là dự phòng khi hết quota GPU, không phải đường chính.
- Phút GPU thật tính cả hàng đợi + cài gói: kernel TTS ngắn tốn ≥ ~3 phút cố định.

## Kết quả P1 (TTS_HOST=kaggle, 1/12/2026)
Đã làm: `kaggle/vieneu/run.py` (cuda|cpu, 48k→24k mono, không secret), `pipeline/tts-kaggle.ts` (start/finish không ném, chỉ đẩy đoạn chưa cache, ghi `tts-<giọng>-NNN.wav` + markTts, session `dir/kaggle-tts.json`, kiểm quota ≥1,5× ước tính, recordGpuUsage), `kaggle.ts` (gpu?, downloadTo stream, PUT timeout theo size, waitKernel, retry 3×2' khi vướng giới hạn kernel), `tts_vieneu.py` tách hàm dùng chung cho worker local và kernel, `render.ts`/`history-render.ts` prefetch trước bước LLM (chuyện đời: trước `track.start("agent")`; lịch sử: song song với đạo diễn cảnh), `TTS_HOST: ${{ vars.TTS_HOST }}` trong daily/render. Rollback: bỏ biến repo TTS_HOST.

Chạy thật `scripts/kaggle-tts-e2e.mts` (GPU T4, 3 đoạn, 7.266 ký tự, giọng Đức Trí):
- 3/3 đoạn về đúng `tts-vieneu-Duc_Tri-00N.wav` + `.txt`; 24 kHz mono s16; 193,2 / 215,5 / 218,2 s = 626,9 s âm thanh (0,081–0,090 s/ký tự, trong dải hợp lý).
- Từ lúc đẩy tới lúc có file: 3,5 phút (kernel 186 s gồm hàng đợi + cài gói + nạp model). Quota GPU Kaggle tăng +2,8 phút (44 → 46/1800).
- Chạy lại: "mọi đoạn đã có file giọng" → không đẩy kernel mới.
Còn nợ: chưa chạy cả video thật (cần kiểm "TTS Kaggle: N/N", lệch narration ≤1% so với local, nghe 3 điểm); API Kaggle không có huỷ kernel nên khi finish quá hạn kernel vẫn chạy tới hết hạn 60'; `recordGpuUsage` chỉ ghi khi có DATABASE_URL (e2e cố ý không đặt).

## Kết quả P2 (RENDER_ENGINE=kaggle, 1/12/2026)
Điều chỉnh so với plan theo số spike (pass cuối CPU chỉ 55 fps): KHÔNG có bộ lọc ffmpeg nào chạy CPU. `kaggle/render/run.py` tự sinh khung bằng torch: máy quay (affine_grid + grid_sample bicubic từ nguồn 2× đã unsharp) → crossfade → eq + vignette (công thức ffmpeg, làm trong YUV) → phụ đề karaoke + thẻ tên vẽ bằng PIL (cỡ chữ theo libass: winAscent+winDescent, viền 5, bóng 2, chữ chuyển vàng từng từ) alpha-composite trên khung → yuv420p thô → ffmpeg `h264_nvenc` (bitrate = min(5 Mbps, shrinkBitrate) nên bỏ fitForRelease) → ghép m4a `-c:a copy`. 2 T4: chia khung ở đầu nhóm crossfade, mỗi GPU 1 encoder, ghép concat `-c copy`. ffmpeg BtbN ghim tag `autobuild-2026-10-31-12-59` (n8.1.3; tag cuối tháng được giữ lâu).
Đã làm: `render-timeline.ts` (planLongShots dùng chung với buildVideo, khung cộng dồn, fadeIn=0 ở ranh nhóm 12) + test khớp `crossfadeGroup` thật; `render-kaggle.ts` (dataset, chờ `RENDER_KAGGLE_MAX_WAIT_MINUTES` mặc định 60, tải stream, kiểm lệch ≤1,5 s, session `kaggle-render.json`, tối đa 2 kernel/video); nhánh trong buildVideo (`RENDER_ENGINE=kaggle` && !PARALLAX && !clips && !hook/progressBar && ≥300 s): vẽ hết ảnh → trộn m4a (tách `soundtrackGraph` dùng chung với pass cuối) → Kaggle; lỗi: `RENDER_FALLBACK=local` / self-hosted / chạy tay ngoài Actions → đường cũ, runner GitHub → QuotaExhaustedError (queued). `joinVideos` thêm cầu mpegts khi mở đầu x264 và thân NVENC khác SPS (concat copy sẽ hỏng hình). Env trong daily.yml/render.yml. Rollback: bỏ biến repo RENDER_ENGINE.
Số đo:
| Mục | Kết quả |
|---|---|
| SSIM `--local` 8 shot (64 s, 1920 khung) so buildVideo (libass thật qua Docker) | trung bình 0,958 (Y 0,941), thấp nhất 0,921; ảnh so sánh `/tmp/p2-compare/compare-t{3,20,40}.png` (trên = cũ, dưới = mới) |
| Kaggle 160 s (4.800 khung), 1 GPU | 88 fps, kernel 123 s, 93,9 MB, lệch thời lượng 0,00 s |
| Kaggle 160 s, 2 GPU | 159 fps (95 + 82 mỗi GPU), kernel 103 s (quota +1,2 phút), 93,4 MB, lệch 0,00 s |
| Ngoại suy 90 phút (162.000 khung) | 2 GPU: 17 phút dựng + ~2 phút cố định ≈ 19–20 phút GPU; 1 GPU ≈ 33 phút. File ≈ 1,78 GB (2,47 Mbps + m4a 110 MB) |
Còn nợ / rủi ro: chưa chạy video 90 phút thật (tải 1,8 GB, 700 shot, cache ảnh nguồn 4 ô); NVENC ra profile Main (x264 cũ High); độ sáng nhẹ lệch ~1,5 mã so với eq+vignette ffmpeg (công thức vignette ở góc lệch vài %); thẻ tên (drawtext) chỉ xấp xỉ; cầu mpegts mới thử với clip 20 s + 40 s; API Kaggle không huỷ kernel (kernel chạy tiếp tới hạn nếu quá hạn chờ, session giữ lại để lần sau tải).
