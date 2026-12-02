# HANDOFF — 2026-12-02 08:10 (đổi máy) — ĐOÀN PHIM AI đang làm dở

## Checkpoint 02/12 sau khi khôi phục handoff

Nhánh tích hợp `feat/CREW-resume` xuất phát từ các nhánh và patch bàn giao, đã nhận `origin/main` tại `6ef6d5c`. Main production vẫn ở commit này.

| Task | Kết quả trên nhánh tích hợp |
| --- | --- |
| 12 | Hàng chờ duyệt và giữ lại, chính sách đăng theo kênh, kiểm quyền trước khi duyệt và trả lại. Hoàn tất ghi công và ảnh bìa lịch sử được gắn với worker giữ lease. |
| 15, 17 | Vai đọc bài học theo kênh. Critic lưu đúng model và output. Script Editor giữ nguyên đoạn ngoài phạm vi sửa và xác minh lại nội dung lịch sử. |
| 19, 20 | Hai kênh nhận cue WhisperX có đối chiếu nguồn. AudioLDM2, Colorist, Retention và Video Artist đã được nối vào pipeline. WhisperX và AudioLDM2 mặc định tắt. Hai lượt spike WhisperX đã dùng hết hạn mức thử theo brief và đều lỗi khi nạp phụ thuộc. |
| 21, 22 | Studio có phòng ban, GPU, quy trình, sổ kinh nghiệm, timeline vai và hàng chờ duyệt. Đã kiểm bằng Chrome mobile với PostgreSQL thử nghiệm, bao gồm trả lại video và lưu trạng thái vai qua tải lại. |
| 22b | Timeline chỉnh tay cho cả hai kênh, lưu nháp và dựng từ nguồn đã mã hóa theo asset. Bản cũ thiếu nguồn vẫn xem được. Đã kiểm undo/redo và lưu nháp qua tải lại trên PostgreSQL thật với dữ liệu tổng hợp. |
| 23 | Review độc lập đã duyệt `d0fad11`. VERIFY large đạt trên snapshot với Devkit `b304128`, 1.720/1.720 test qua. Chưa SHIP. Hai video production và tám khung hình còn chờ runner có phiên CLI. |

Tài khoản Google đã chạy được Antigravity CLI trên máy Mac, trả lời đúng câu kiểm tra và màu của video tổng hợp. Runner Actions hiện là `ubuntu-latest`. Năm runner tự quản đều offline tại lần kiểm tra. Các lượt render production cần chạy trên runner có `MATON_AGY_BIN` và phiên đăng nhập tương ứng.

Ba lỗi tích hợp có log tái hiện và RCA tại `.devkit/rca/feat/`. VERIFY ghi waiver test-first cho lịch sử kế thừa. Bản Devkit dùng cho lần kiểm tra nằm ở worktree riêng, có hai bản sửa cho tên nhánh chứa dấu gạch chéo và kiểm tra lịch sử Git dài. Devkit cài chung trên Mac vẫn ở `c71ea16`.

## Checkpoint 2026-12-02 08:36 (UTC+7)

Claude dừng vì API 429 khi đang sửa Task 12 và 19 sau review.

- **Task 12 — Đăng lai và Chờ duyệt.** Tiếp tục từ `feat-CREW` tại `21a03f7`. Review yêu cầu bổ sung nhãn hai trạng thái trong Studio, đưa video lịch sử đã duyệt qua bước tạo tiêu đề và ghi công, và loại video bị giữ khỏi phép tính tồn kho. Khôi phục [patch mã nguồn](docs/superpowers/sdd/2026-12-01-doan-phim-ai/wip/task-12-2026-12-02.patch) và [design brief](docs/superpowers/sdd/2026-12-01-doan-phim-ai/wip/task-12-crew-design.patch).
- **Task 19 — WhisperX và phụ đề.** Tiếp tục từ `crew-t19` tại `d53eb27`. Vòng sửa đang xử lý cờ căn phụ đề mặc định tắt và cảnh báo khi dùng quá 70% GPU tuần. Kiểm tra việc nối phụ đề căn chỉnh cho chuyện đời. Khôi phục [patch mã nguồn](docs/superpowers/sdd/2026-12-01-doan-phim-ai/wip/task-19-2026-12-02.patch) và [script đo](docs/superpowers/sdd/2026-12-01-doan-phim-ai/wip/task-19-align-test.patch).
- **Task 17 — Critic.** Vòng sửa 2 đã có trên `origin/crew-t17` tại `f5bc4de`, chờ review lại.
- **Task 18 và 21.** Đã merge vào main tại `0b0ab98` và `0b0e340`. Claude báo 1.581 test pass sau hai merge. Task 21 cần cập nhật truy vấn Chờ duyệt khi tích hợp Task 12.

Bốn patch đã được đối chiếu với hai worktree gốc. Khi khôi phục trên máy khác, lấy patch từ main, dùng checkout sạch tại commit nền tương ứng, chạy `git apply --check` rồi `git apply`. Hai worktree gốc đã có phần sửa này. Các mục 15, 20, 22, 22b và 23 vẫn theo dõi trong ledger bên dưới.


**Đã merge vào main (08:20): Task 1–11, 11b, 13, 14, 16** (commit merge `80a0df8`, điểm `9bc9bed`). Phần còn lại ở nhánh `feat-CREW` (Task 12 chưa review) + 4 nhánh phụ `crew-t17/18/19/21` — đã push, tự push lại mỗi 5 phút tới ~11:15 nếu máy nhà còn bật. Khi làm tiếp: rebase/merge `main` vào các nhánh đó trước.
**Lưu ý:** từ lần daily kế tiếp, pipeline trên main đã chạy Film Editor + QC máy + Gemini (nếu có key) + vòng sửa + Analyst. Migration `0012_crew` áp khi Vercel build. Chính sách đăng giữ như cũ cho tới khi merge Task 12 (video QC "approval/held" bị đặt status failed + Telegram — xem Task 11 interim).
Spec: `docs/superpowers/specs/2026-12-01-doan-phim-ai-design.md` · Plan: `docs/superpowers/plans/2026-12-01-doan-phim-ai.md` (25 task, có Task 11b, 22b) ·
Sổ theo dõi (ledger, mọi quyết định, lỗi review đã sửa, nợ minor): `docs/superpowers/sdd/2026-12-01-doan-phim-ai/progress.md` — ĐỌC TRƯỚC. Brief + report từng task cùng thư mục. Design brief devkit: `.devkit/design/CREW.md`.

## Resume trên máy mới
```
git fetch origin && git checkout feat-CREW
pnpm install            # node_modules máy cũ đã thiếu three/esbuild → build/test UI lỗi
# nhánh phụ: git worktree add ../crew-t17 crew-t17 (tương tự t18, t19, t21) hoặc merge thẳng vào feat-CREW sau khi review
```
Quy trình đang dùng: superpowers:subagent-driven-development + devkit (dk-builder model sonnet, dk-reviewer model opus — gate devkit bắt buộc model này). Mỗi task: brief → dk-builder → review (spec + quality) → vòng sửa ≤5 → ghi ledger. Chạy song song thì MỖI agent một worktree riêng (2 agent chung 1 worktree đã làm lệch message 2 commit: e5881a0 chứa code Task 11b, 705fb94 chứa code Task 16 fix — nội dung đúng, message sai).

## Trạng thái task (08:10)
| Task | Trạng thái | Ở đâu |
|---|---|---|
| 1–11, 11b, 13, 14, 16 | ✅ xong, review sạch, **đã merge main** | main |
| 12 đăng lai + Chờ duyệt | code xong `8f99b92`, **CHƯA review** | feat-CREW |
| 17 Critic + Script Editor | đang vòng sửa 1 (Critical: đoạn lịch sử sửa không qua fact-check vẫn lưu; alignment đoạn; warning) — commit cuối `162c0e1` | crew-t17 |
| 18 Research | sửa vòng 1 xong `e21c23b`, **CHƯA re-review** | crew-t18 |
| 19 WhisperX/SFX/spike | `c3f3df4` + phần dở chưa commit (đo WhisperX trên Kaggle đang chạy, nối alignedCues lịch sử) → patch `docs/superpowers/sdd/2026-12-01-doan-phim-ai/wip/crew-t19-uncommitted.patch` | crew-t19 |
| 21 Command Center + Nhân sự | `c3537d9` + vòng sửa 1 dở → patch `wip/crew-t21-uncommitted.patch` | crew-t21 |
| 15 các vai đọc Sổ kinh nghiệm | chưa làm (render.ts/history-transitions truyền `lessons: ""` — nối `lessonsFor`) | — |
| 20 Colorist/Retention/Video Artist | chưa làm | — |
| 22 các phòng/GPU Center/Quy trình/Sổ kinh nghiệm/swimlane | chưa làm | — |
| 22b màn dựng chỉnh tay (spec §14) | chưa làm | — |
| 23 review toàn nhánh + finish-task + merge + chạy thật 1 video/kênh | chưa làm | — |

Áp patch dở: `git checkout crew-t21 && git apply docs/.../wip/crew-t21-uncommitted.patch` (patch lấy từ worktree lúc 08:06, có thể chưa hoàn chỉnh — chạy test lại).

## Việc nối tiếp đã ghi (TODO)
- Task 21 phải đổi truy vấn "Chờ duyệt" sang `eq(videos.status, "awaiting_approval")` (Task 12 đã thêm status).
- Nối alignedCues (WhisperX) cho chuyện đời trong `pipeline/render.ts` (Task 19 chỉ làm nhánh lịch sử).
- Task 12 `revise:<id>` hiện chạy lại cả vòng QC (chưa resume từ EDL đã lưu) — xem task-12-report §Giới hạn.
- Sửa thẻ chữ: `drawbox` theo thời gian không chạy trên ffmpeg này → vệt đỏ thẻ chữ đứng yên/lệch (lỗi thấy ở video #10000).
- Minor nợ: xem các dòng "minor (deferred)" trong progress.md.

## Cần chủ kênh
- Kết nối lại YouTube cho 2 kênh (thêm quyền yt-analytics.readonly).
- Mua gói Google AI Pro → đăng nhập Gemini CLI → secret `GEMINI_OAUTH_CREDS` (QC xem video đi đường CLI trước; chưa có thì dùng GEMINI_API_KEY).
- Kênh Nhật về Lữ Thuận: xác nhận channelId cho Research.
- Video #10000 đã CHẶN đăng (status failed) — dựng lại sau khi đoàn phim merge.
- Grok: `GROK_AUTH_JSON` đã set (main), kênh lịch sử vẽ Grok trước.

---

# HANDOFF — 2026-12-01 tối (đổi máy)

Resume: `git pull` trên `main`. Mọi nhánh đã merge (trừ `spike/framepack` cũ).

## Hôm nay đã lên `main`
| Việc | Ghi chú |
|---|---|
| UI Select tự thiết kế + bớt viền (`4a647a2`) | Đã deploy Vercel |
| Fix resvg panic bản đồ (`c513bf2`) | Trận geocode lệch ngoài tuyến → abort cả run (46604338259) |
| Fix hình video lịch sử (`b8db4c7`) | Bản đồ zoom ≥2°, sprite giữ alpha, thẻ chữ không còn thanh đỏ trống, phụ đề 48 ký tự chia đều, prompt ảnh bắt đúng bối cảnh (cấm đồ châu Âu) |
| **GPU migration** (`2ecb520`) | Plan + số đo: `docs/superpowers/plans/2026-12-01-gpu-migration.md`. TTS VieNeu trên Kaggle (RTF 6,97×), dựng video dài torch+NVENC 2×T4 (~165 fps, 90' ≈ 20' GPU, SSIM 0,958), log `⏱` từng bước |
| OpenRouter dự phòng viết truyện | Gemma 4 31B free (50 lượt/ngày), đã chèn vào `ai_routing.story` sau 2 route Claude |

## Biến repo — ĐÃ TẮT LẠI 02/12 01:30 VN
Đã xoá `TTS_HOST`, `RENDER_ENGINE` (chỉ còn `RENDER_FALLBACK=local`, vô hại khi không bật Kaggle). Lý do: lần chạy thật đầu (#20, run 46645694685) kernel dựng `mts-render-run-mx4scvuk` đứng **queued 60 phút không được cấp GPU** → lùi CPU → video 102' quá timeout 355'. Kernel thử tí hon `mts-spike-run-mx4z86wh` (chỉ in phần cứng) đẩy 17:34 UTC cũng **queued >55 phút**. Quota GPU còn dư (50'/30h, refresh 05/12), không có kernel nào đang chiếm slot. → Kaggle không cấp GPU cho tài khoản lúc đó (hàng đợi/hạn chế phía Kaggle), chưa rõ nguyên nhân.
Trước khi bật lại: (1) kiểm kernel thử chạy được (`pnpm exec tsx --env-file=.env.local scripts/kaggle-spike.mts --only hardware`), (2) sửa render-kaggle/tts-kaggle: còn `queued` quá ~10 phút thì bỏ (lùi CPU sớm hoặc video về queued), đừng chờ 60 phút, (3) bật lại `TTS_HOST=kaggle`, `RENDER_ENGINE=kaggle`.
Số đo #20: vẽ 80 ảnh Codex 97 phút (12:43→14:20 UTC) — phần tốn phút Actions lớn nhất sau khi dời dựng.

## Đang chạy lúc rời máy
- Run 46645694685: video #20 (102') — LẦN CHẠY THẬT ĐẦU của TTS+dựng trên Kaggle. Đọc log `⏱` / "TTS Kaggle" để lấy số phút thật. Lần trước #20 chết timeout 355' ở bước ghép CPU.
- Run 46651906165: video lịch sử #10000 (54') dựng lại bằng code đã fix hình. #10094 (24,7') là bản dựng từ kịch bản cũ — bỏ.

## Việc tiếp
1. Kiểm 2 run trên (thời lượng, phụ đề, bản đồ, thẻ chữ, sprite) — xem vài khung.
2. P3: đo phút Actions 7 ngày (`gh api .../actions/runs` cộng `run_duration_ms`), mục tiêu ≤1.600/tháng. Vượt → P4 (song song Short/thumbnail khi chờ kernel; async callback Kaggle→Vercel). Mac KHÔNG bật → không dựa runner Mac.
3. P6: chuyển repo private theo checklist trong plan.
4. Mở đầu chuyện đời: repolish 13 video #7–#19 xong nhưng biên tập viên AI đánh "chưa đạt" 12/13 — chưa quyết soi luật chấm hay để vậy.

## Lưu ý
- Kaggle: CHỈ 1 tài khoản (ToS). API không huỷ được kernel.
- Script đọc DB từ máy: đặt file trong repo (cần package `postgres`), `set -a; source .env.local`.

---

# HANDOFF — 2026-11-28 (đổi IDE)

Resume: `git pull` trên `main`. Mọi nhánh dưới đây đã merge (trừ khi ghi "chưa").

## Hôm nay đã lên `main`
| Việc | Ghi chú |
|---|---|
| Id mới từ 10000 (`drizzle/0010_id_floor.sql`) + nhãn chủ thư mục cache `owner.tag` (`pipeline/render-dir.ts`) | Từ 23/11 Supabase đếm id lại từ 1 → video chuyện đời #11, #12, #15–#21 dùng nhầm ẢNH của video Neon cùng số. Video đã đăng trong nhóm này cần chủ kênh tua kiểm, lệch thì `replace:<id>` |
| Chuyện đời: mở đầu giữ chân | Bỏ kiểu "Tôi năm nay … tuổi", `LIFE_OPENING_RULES` + biên tập viên AI chấm 300 từ đầu (editor.ts nhận bộ luật theo thể loại), 1 lời mời đăng ký cuối hồi 2. Giữ chân cũ 12,8% (rơi ~60% trong 1–2 phút) — đo lại 7 ngày đầu truyện viết sau 28/11 |
| Lịch sử: mở đầu giữ chân | `HISTORY_OPENING_RULES` + biên tập viên, 1 lời mời đăng ký cuối hồi 1; viết lại phần mở vẫn dùng hồ sơ tư liệu, soát sự thật lượt cuối vẫn chạy |
| Kênh lịch sử tự chạy trọn vòng (`historyauto:<seriesId>`) | Thiết kế: `docs/superpowers/specs/2026-11-28-lich-su-tu-chay-design.md`. Ngày lẻ daily dispatch render.yml; mỗi job MỘT việc nặng: hoàn tất+đăng video ready → dựng video queued → (đủ kho thì thôi) → viết kịch bản mới. Meta + mô tả (nguồn Wikipedia, ghi công nhạc/ảnh Commons ≤4900 byte, phần dư đăng bình luận khi video đã public), thumbnail tranh Commons thật. Bật autopilot bộ #2 bằng `drizzle/0011`. Review đối kháng: `.devkit/reviews/lich-su-auto.md` |
| Giọng VieNeu-TTS miễn phí (CPU) | Chuyện đời nam Đức Trí / nữ Thục Đoan (thoại nữ Ngọc Linh, Mỹ Duyên); lịch sử Thanh Bình. VieNeu → ivoi → Gemini; `TTS_ENGINE=ivoi|gemini` để quay về. Action `.github/actions/setup-vieneu` |

## Cần chủ kênh làm
- Kết nối YouTube cho kênh **Sử Ký Kể Chuyện** trong Studio (chưa kết nối thì video lịch sử dựng xong nằm chờ, không tự đăng).
- (Tuỳ) thêm `DB_URL` Supabase vào `.env.local` để chạy script/đọc DB từ máy nhà.
- Kết nối lại YouTube cho Sử Ký Kể Chuyện + Chuyện Đời Lắng Đọng để cấp quyền YouTube Analytics (đọc giữ chân).

## Còn dở / theo dõi
- Neon vẫn khoá (vượt hạn mức). `neon-watch` (mỗi ngày 8h07 VN) thấy Neon mở là **TỰ GỘP** vào Supabase rồi báo Telegram — không xoá, id cũ đổi sang ≥ 10000, dấu `neon_merged` chống gộp hai lần (selftest 13/13). Gộp xong thì xoá `neon-watch.yml`.
- Lượt dựng thử VieNeu: run 46137108282 (video #21) — xem giọng/phụ đề có khớp.
- Video lịch sử đầu tiên chạy thật: xem log job `historyauto:2`, kiểm mô tả + ghi công + thumbnail trên YouTube.
- Dữ liệu mẫu giọng ở `C:\Users\admin\voice-test` (máy nhà, không trong repo).

---

# HANDOFF — 2026-11-12 đêm (Windows) — "bấm vào là cuốn"

Resume: `git pull` trên `main`. Spec: `docs/superpowers/specs/2026-11-12-hook-he-thong-design.md`, plan: `docs/superpowers/plans/2026-11-12-hook-he-thong.md`.

## Số liệu gốc (vidIQ, kênh đã kết nối)
CTR thumbnail 0,89–1,41% (~12k hiển thị); chương 1 còn 59% người xem ở giây 20 (rơi 40% ở giây 10–20 do đọc tên truyện/chương + tả cảnh); bàn tay vàng tới 7:23 mới xuất hiện.

## Đã lên `main` hôm nay
| Việc | Ghi chú |
|---|---|
| Bộ 20 tag cố định của chủ kênh luôn đứng đầu | `src/lib/youtube-tags.ts` |
| Đổi tên kênh → Thôn Phệ Audio (code); link kênh theo ID | `src/lib/channel.ts`. Tên/handle trên YouTube chủ kênh tự đổi trong Studio |
| Luật mở đầu mới (câu đầu là thoại/xung đột, thoại >½ 300 từ đầu, bỏ văn chồng tính từ) | `OPENING_RULES` trong `src/lib/story/prompts.ts`, áp MỌI bộ |
| Biên tập viên AI chấm 300 từ đầu sau lượt viết đầu, viết lại ≤2 lần | `src/lib/story/editor.ts`; chỉ chạy ngoài Vercel; không đạt → Telegram |
| Thần Ấn = hệ thống (bible series 4) | đã chạy `hethong:4` (run 43252091819): bible có mục `## THẦN ẤN — HỆ THỐNG`, 0 chương bị trả về vì chương 19–22 đã có row video |
| Không đọc tên truyện/chương ở đầu video | `pipeline/narration.ts` |
| Cache TTS ghi kèm văn bản (đổi văn bản → đọc lại) | `pipeline/tts-cache.ts` |
| Tiêu đề/thumbnail: con số + bàn tay vàng + hậu quả lớn, cấm tên nhân vật; cold open nhịp 0–3/3–20 giây | `src/lib/meta-rules.ts` |
| Thumbnail tập + `thumbs:<id>` gửi kèm ảnh mẫu nam chính | `thumbnail(..., { refs })` |

## Còn dở
- Tập #33 (Tập 4, chương 13–15): đã XOÁ bản cũ trên YouTube, CHƯA ghép lại (bị chặn bởi một bản gộp "đang làm" + TTS hết lượt). Daily tự ghép khi hết chặn; không thì chạy `render.yml` với `compile:4` sau ~15h VN.
- Chương 19–22 viết theo luật CŨ (đã có row video chờ render). Luật mới + "Thần Ấn thức tỉnh" bắt đầu từ chương 23 (chương mở tập kế tiếp là 25).
- Ngôi kể "Ta" (video tham khảo Panda Tu Tiên 1M view kể ngôi 1) — chờ chủ kênh quyết; đổi bằng `series.style`.
- Đo lại sau 3 tập mới: vidIQ `audience_retention` (1%/2%/5%) + `thumbnail_ctr` 7 ngày đầu, so tập 1–3.
- Deferred nhỏ: chạy `hethong:4` lần 2 sẽ reset cả draft mới viết; style cũ không được log trước khi ghi đè.

---

# HANDOFF — 2026-11-12 tối (Mac → máy khác)

Resume: `git pull` trên `main` — mọi thứ đã push, không có branch dở.

## Hôm nay đã lên `main` (Actions chạy code từ main)
| Việc | Commit | Ghi chú |
|---|---|---|
| Bỏ FLUX, ảnh chỉ GPT (codex gói Plus) | 7f4b68e | `IMAGE_ALLOW_FLUX=1` để bật lại |
| Z-Image (Kaggle) vẽ phụ — TẮT mặc định | 9f1797b, 27676b7 | `ZIMAGE=1` bật; T4 bf16 1024×576 ~150s/ảnh; GPU để dành cho clip |
| 20–24 clip/chương; chương mở tập 40–44 | 9b0c858, 92ff18a | |
| Mở đầu tập: clip mọi cảnh + chữ HOOK + boom giây 0 | fdea9a5 | `coldOpenClips` trong episode.ts |
| Vùng giữ chân 30 phút đầu tập (chương mở tập ~10s/ảnh zoom) | 06b14ce, 92ff18a | `HOOK_ZONE_SECONDS`, `isEpisodeOpener` |
| Ảnh bị OpenAI chặn kiểm duyệt 2 lần → cảnh nền an toàn | c993964 | chương 18 từng lỗi vì việc này |
| SFX hết "xèo xèo" (bỏ nhiễu dải cao, boom sine trượt) | 704bc38 | đo: `scripts/sfx-measure.mjs` |
| Phụ đề/cắt cảnh khớp giọng (silencedetect) | ac247c0 | chương 19: ranh giới câu đúng khoảng lặng 10/33 → 27/33 |
| Học kênh top: giọng ×1,2, phụ đề đốt cứng suốt chương, cắt thẳng | 296adf3 | `NARRATION_TEMPO`, `SEGMENT_SUBS=0` tắt phụ đề |
| Góc máy ảo ~4s/shot, đẩy máy chậm | 963c875 | 14,4 cắt/phút (top 13–15); `SHOT_CUTS=0` tắt |
| Prompt truyện "viết cho tai nghe" + dàn ý ghi chương mở tập | 6da2bff | chương đã có dàn ý vẫn theo dàn ý cũ |
| Giữ mặt nam chính: ngoại hình + ảnh mẫu cố định cả bộ (codex `-i`) | 95004d7 + commit cuối | `hero.ts`, key `hero_ref_<seriesId>` trong app_settings; áp cả mở đầu tập, Short, thumbnail |
| Web: perf trang chi tiết + cache hạn mức; Z-Image nguồn free riêng | 01cbb39, 39347c3 | Vercel đã có KAGGLE_* |

## Nghiên cứu kênh top (10 video)
Đối thủ gần nhất: **Não Phẳng Tu Tiên** (ảnh AI 3D donghua, 505–650k view): 13–15 cắt/phút, phụ đề đốt cứng 1 vế câu, 240–290 âm tiết/phút, cắt thẳng, mở in medias res ngôi thứ nhất, thumbnail poster (thư pháp + ruy băng "Phần x-y").
CHƯA làm: kể ngôi thứ nhất "ta" (cần user quyết), thumbnail poster, tiêu đề 80–100 ký tự có "Phần".

## Cần kiểm ở lượt render tới (chương 18 = video #32 đang queued; chương 22 chưa đọc giọng)
- Ảnh mẫu nam chính tạo lần đầu trên Actions (máy local KHÔNG giải mã được CODEX_AUTH_JSON — SECRETS_KEY sai) → log "ảnh mẫu" + app_settings `hero_ref_4` phải có `jpg`.
- Video phải có: phụ đề suốt chương, ~14 cắt/phút, 0 khoảng đen, giọng ~230 âm tiết/phút, nam chính 1 mặt.
- Đo nhanh: `gh release download video-<id> -p long.mp4`, ffmpeg `select='gt(scene,0.3)'` + `blackdetect`.

## Xem trước trên máy (không GPU, không tốn lượt GPT)
`FFMPEG=<ffmpeg có drawtext+libass> pnpm exec tsx scripts/preview.mts 19 4 2600 <thư mục ảnh GPT> chapter`
ffmpeg Homebrew 9.x thiếu drawtext/ass → dùng bản static có libass. Ảnh GPT thật: `gh release download video-26 -p "long-img-1?.jpg"`.

## Giới hạn đã đo (đừng thử lại)
- Kaggle T4 (sm75): tối đa 2 kernel GPU cùng lúc. Ngõ cụt: FramePack (branch `spike/framepack`), CogVideoX, Z-Image fp16 (đen). Nhân vật "diễn" thật cần GPU trả phí/API video — user chọn giữ free.
- Free image API: Gemini ảnh limit 0; Cloudflare model đẹp tốn neuron; Pollinations ~2 USD/tháng.
- Gemini TTS 10 lượt/ngày (hết thì video chờ hôm sau).

## Quyết định của user
- Giữ định dạng tập dài, free; 30 phút đầu tập phải cuốn.
- KHÔNG dùng tài khoản Codex Pro trên máy cá nhân cho pipeline.
- KHÔNG ghép cốt truyện 3 bộ hit (bản quyền) — chỉ học khung thể loại (HIT_FORMULA).

---

# Lịch sử (handoff 2026-11-11, giữ để tra)

# HANDOFF — 2026-11-11 22:30 (i2v "làm như phim" + tiếng hiệu ứng + màn kết)

Resume: `git pull && git checkout wip/film-mode`. Nhánh này đi trước `main`; `main` đã có hết phần i2v.

## Đã xong trên `wip/film-mode`

### Tiếng hiệu ứng cho clip động — xong, đã đo (`2885923`)
- `pipeline/sfx.ts` nối vào `buildStillVideo` → `episodeMuxArgs` (input thứ 4 `[3:a]`, amix 3 nguồn, **không** sidechain theo giọng).
- Chỉ cảnh có clip THẬT (`file` đã tải về) mới kêu; mốc ở giữa lúc mờ chéo vào clip; bỏ mốc vượt độ dài chương.
- Seed `anoisesrc` cố định theo (loại, thứ tự) → dựng lại ra đúng file cũ, mà 2 tiếng cùng loại vẫn khác nhau.
- `SFX_TRIM_DB` cân độ to cảm nhận: đo LUFS từng tiếng rồi bù về mốc thiết kế. **Trước khi cân, "nổ" là tiếng NHỎ NHẤT** (-29,8 LUFS, dưới sấm 7 dB) — đúng thứ user muốn nghe thì không nghe thấy.
- `SFX_GAIN = 1` (still.ts): đo được **từ 1,5 trở lên đỉnh thật của cả tập vượt 0 dBFS** dù đã có `alimiter=0.9` (hard limit sinh đỉnh giữa hai mẫu). Đừng nâng quá 1.
- Đo lại khi sửa mức: `pnpm exec tsx scripts/sfx-measure.mjs --mix` (cần ffmpeg trong PATH).

### Màn kết kêu gọi thích/chia sẻ/đăng ký — xong, đã xem hình
- `pipeline/outro.ts` (thuần) + `makeOutro` trong `episode.ts` + ghép ở `compile.ts` (sau khối cold open).
- Nền = khung hình 3 giây trước khi hết video (không vẽ ảnh mới → không tốn quota, nhìn liền mạch), phóng chậm 6%, phủ đen 0,45.
- Chữ căn trái, **chừa hẳn cột phải** cho thẻ End Screen thật — toạ độ ở `OUTRO_CARD_SLOTS` (1300,250 và 1300,580 · 480×270).
- **Thẻ bấm được KHÔNG đặt được qua API** — YouTube Data API không có End Screen, phải làm tay trong Studio. Màn kết này chỉ in hình.
- Đã kiểm thật: 15,00s, chữ ký luồng **trùng khít** chương tĩnh nên `concatLongs` ghép `-c copy`, tập 12s + 15s = 27,02s.
- Mục lục không đổi (không thêm mốc, chỉ chương cuối dài thêm 15 giây).

### "Nhân vật không di chuyển" — ĐÃ ĐO TRÊN KAGGLE, chốt khóa 0,3

Chạy `i2v-sweep` thật (T4, LTX 2B distilled, ảnh `long-img-1.jpg` của video-26 — cận mặt + hào quang tím, ca khó nhất). Kernel: `mts-i2v-run-0-mwca1mcs`, 6 ô ~40–58s GPU mỗi ô, tổng ~17 phút kể cả xếp hàng.

| # | kiểu | khóa cuối | YDIF | SSIM | đọc ra gì |
|---|---|---|---|---|---|
| 0 | effects | 0 | 7,60 | 0,599 | **trôi, không dùng được** |
| 1 | effects | **0,3** | **2,75** | **0,802** | **← đã chốt làm mặc định** |
| 2 | effects | 0,5 | 2,01 | 0,816 | mặc định cũ |
| 3 | action | 0 | 9,35 | 0,566 | trôi nặng nhất |
| 4 | action | 0,3 | 2,06 | 0,822 | kém ô 1 |
| 5 | action | 0,5 | 1,55 | 0,832 | ít động nhất |

**Hai kết luận, cả hai đều ngược với giả thiết ban đầu:**

1. **YDIF cao ở khóa 0 là đo sự TRÔI, không phải diễn xuất.** Nhìn khung giữa clip (t=2s/4s): model đã bỏ cảnh — mất hào quang tím, mất mắt phát sáng, mất vương miện, trời nắng nhạt, nhân vật ngồi dậy thành cảnh khác. Đừng tin YDIF một mình, luôn phải xem khung hình.
2. **Giả thiết "`changing pose` trong negative trói tay model" là SAI.** Bỏ từ đó ra làm chuyển động *giảm* (2,06 vs 2,75 ở cùng khóa 0,3) và trôi mạnh hơn ở khóa 0. Với LTX 2B, prompt không phải nút thắt — cái neo khung cuối là thứ giữ bức tranh lại, và model đánh đổi "nhân vật cử động" bằng "đổi luôn cả cảnh".

**Đã áp dụng**: `CLIP_END_STRENGTH` 0,5 → **0,3** (+37% chuyển động, SSIM gần như không đổi). Giữ nguyên prompt kiểu `effects`.

**Nước đi tiếp theo nếu vẫn muốn nhân vật diễn**: phải đổi MODEL, không phải sửa prompt. Thử LTX 13B distilled fp8 hoặc Wan 2.1 1.3B i2v — đo VRAM + thời gian trên T4 trước, rồi chạy lại `i2v-sweep` (ô `action` giữ nguyên trong code để đo lại với model mới).

### Bộ dò (công cụ) — dùng lại được
- **Phát hiện**: production đang vừa xin hành động vừa cấm — prompt `motionPrompts` ghi "no walking, fighting, swinging weapons" và `MOTION_NEGATIVE` có `changing pose`. Nhân vật đứng im là đúng như đã ra lệnh, chưa chắc tại model yếu.
- `pipeline/i2v-sweep.ts` + CLI: **6 ô trong MỘT lượt Kaggle** (2 kiểu prompt × 3 mức khóa khung cuối 0 / 0,3 / 0,5), rồi in bảng YDIF (động tới đâu) + SSIM khung cuối so ảnh gốc (trôi tới đâu).
- `MOTION_NEGATIVE` chuyển về `i2v-plan.ts` và gửi kèm manifest; `run.py` nhận ghi đè **từng clip** (`endStrength` / `frames` / `negative`).
- Phần đo đã kiểm tại máy: clip tĩnh YDIF 0.000, clip động 3.050; SSIM giống nhau = 1, khác = 0.714.

## Việc còn lại

1. **Thử model lớn hơn cho chuyển động nhân vật** (xem phần đã đo ở trên — prompt đã hết đường, phải đổi model).
   Chạy lại bộ dò sau khi đổi model:
   ```
   set -a; . ./.env.local; set +a
   pnpm exec tsx pipeline/render.ts i2v-sweep C:/Users/admin/i2v-in
   gh release download video-26 -p 'long-img-1.jpg' -D C:/Users/admin/i2v-in   # lấy ảnh thử
   ```
   **Luôn mở clip ra xem**, đừng chỉ đọc bảng số: YDIF cao có thể là trôi (đã dính một lần).
2. **Nhân vật nói như phim (lời thoại + khớp môi)** — Large, chưa đụng.
   - Giọng: Gemini TTS multi-speaker (`pipeline/tts.ts`), quota model tốt nhất 10 lượt/ngày → dễ cạn.
   - Khớp môi: spike 1 cảnh trên Kaggle T4 (LatentSync 1.5 ~ vừa 16GB?; Wav2Lip mờ). Cảnh 2 nhân vật cần biết ai nói. Chỉ đưa vào pipeline nếu đẹp.
3. **Nghe thử tiếng hiệu ứng bằng tai** — tôi mới cân bằng số đo (LUFS/đỉnh), chưa ai nghe. File mẫu: `pnpm exec tsx scripts/sfx-measure.mjs --mix` rồi mở `.cache/sfx-measure/mix-gain-1.wav`.
4. **Đặt thẻ End Screen trong Studio** cho tập đầu tiên có màn kết, theo toạ độ `OUTRO_CARD_SLOTS`.

## LỊCH DAILY BỊ GITHUB ĐẨY LÙI 2–12 TIẾNG (đã đo, 14 lượt gần nhất)

**KHÔNG phải hết phút** — tháng 11 dùng 1455/2000 phút, không tốn tiền (`gh api users/<user>/settings/billing/usage`;
endpoint `billing/actions` cũ đã bị gỡ, trả 410).

Cron `17 1,13 * * *` nhưng lượt chạy THẬT lệch rất xa:

| cron danh nghĩa | chạy thật | trễ |
|---|---|---|
| 11/11 01:17Z | 07:47Z | 6,5 giờ |
| 10/11 13:17Z | 20:29Z | 7,2 giờ |
| 10/11 01:17Z | 03:33Z | 2,3 giờ |
| 09/11 13:17Z | 19:47Z | 6,5 giờ |
| 08/11 01:17Z | 10:18Z | 9,0 giờ |
| 07/11 13:17Z | 00:34Z (hôm sau) | 11,3 giờ |
| 07/11 01:17Z | 12:57Z | 11,7 giờ |

Trung vị ~6,5 giờ. Đây là hành vi đã biết của GitHub với `schedule` (hàng đợi ưu tiên thấp), không sửa được từ phía repo.

**Hệ quả**: ghi chú trong `daily.yml` nói "lượt 8h17 viết + render + dựng tập kịp lịch đăng 15h" là **SAI thực tế** —
với trễ 6,5 giờ thì nó khởi động lúc ~14h47 VN, và lúc trễ 9–11 giờ thì chạy SAU cả giờ đăng. Đó là lý do chương dồn lại,
rồi lượt sau phải render bù 8 chương + 2 tập và đụng trần `timeout-minutes: 240` (10/11 mất 389 phút, 11/11 mất 240 phút — huỷ, mất trắng việc).

**Đã làm**: Vercel Cron gọi `/api/cron/daily` → dispatch sang GitHub (`workflow_dispatch` chạy NGAY, không qua hàng đợi đó).
`vercel.json` khai 2 lượt 01:17 và 13:17 UTC. Đổi giờ cron GitHub thì vô ích vì độ trễ dao động 2–12 giờ, không căn nổi.
Cron trong `daily.yml` **vẫn giữ làm lưới an toàn** — Vercel hỏng thì muộn còn hơn không; chạy trùng cũng rẻ vì daily tự kiểm tồn kho rồi thoát sớm.

### CẦN ĐẶT TRÊN VERCEL thì cron mới chạy (Settings → Environment Variables)

| Biến | Giá trị |
|---|---|
| `CRON_SECRET` | chuỗi ngẫu nhiên tự đặt — Vercel tự gửi kèm `Authorization: Bearer <giá trị này>`; **thiếu thì route trả 503** chứ không chạy mở toang |
| `GH_TOKEN` | PAT GitHub có quyền ghi Actions (fine-grained: repo `ma-ton-studio`, Actions = Read and write) |
| `GITHUB_REPOSITORY` | `trongbao123/ma-ton-studio` |
| `I2V_PROGRESS_TOKEN` | `YbGFsyc-6h0I_wKkn801yOn1V72tAzql` (đã đặt sẵn bên GitHub Actions) |

Gói Hobby cho tối đa 2 cron job, mỗi cái 1 lần/ngày, kích hoạt ngẫu nhiên trong GIỜ đã khai — tức sai số ~1 giờ
thay vì 6,5 giờ như hiện nay. Đang dùng đúng 2.

Thử tay: `curl -H "Authorization: Bearer <CRON_SECRET>" https://ma-ton-studio.vercel.app/api/cron/daily`

## Vận hành
- **Lượt daily 20:17 ngày 11/11 KHÔNG chạy** — tới 20:51 vẫn chưa thấy trên Actions (lượt cuối là `render` 19:23). Cả 2 runner tự host (`win-1`, `win-2`) đang offline nhưng `RUNNER_LABEL` không đặt nên lẽ ra chạy `ubuntu-latest`. Cần xem còn phút Actions của repo private không (`gh` hiện thiếu scope `user` để đọc billing).
- Lượt daily 11/11 14:47 bị cancel ở mốc 240 phút do render bù 8 chương + 2 tập — tự lành (requeueStuck + short-backfill).
- Chạy test Kaggle: `pnpm exec tsx pipeline/render.ts kaggle-test /tmp/i2v-in`.
- Giấy phép tiếng: KHÔNG dùng MMAudio/AudioLDM2 (CC-BY-NC). `sfx.ts` tự sinh bằng lavfi nên không vướng. Nâng cấp sau: Stable Audio Open (community license, cần HF token gated).

## Bổ sung sau review

Cả duyệt đăng và trả lại đều dùng ID của bản xuất đã xem. History finish chỉ lấy đúng release asset đã claim. Hai kênh có thể áp ghi chú lên EDL đã lưu cùng nguồn tương ứng. Video Artist từ chối cấp GPU khi thiếu số liệu và giữ seed ổn định qua các batch. Hàm reviewVideoWindow đã chấm MP4 tổng hợp bằng phiên Gemini trên Mac, trả về ba tiêu chí có điểm và một lỗi. Kiểm thử checkout sạch đã tái hiện lỗi route types và xác nhận lệnh typecheck tự sinh kiểu trước khi chạy tsc.

### Kết quả kiểm tra bản tích hợp f53b4f2

Build production và typecheck đã qua. Vitest chạy với một worker, đạt 1.717/1.717 test trong 169 file. Dựng tay có lease 30 phút với heartbeat, cho phép tiếp tục cùng job và nháp đã lưu khi hết hạn. Asset của worker cũ không thể thay thế bản xuất của worker vừa lấy lại lease.

VERIFY large dừng ở RCA. F1 là lỗi route types đã tái hiện bằng fixture checkout sạch, sửa trong package.json. F2 là một lần VERIFY bị merge xen giữa, khiến tsc thấy marker xung đột. Commit sau merge đã giải quyết marker. F3 là lỗi lint khi đọc đồng hồ trong component, đã sửa bằng cách tính thời hạn khi đọc snapshot. Lần chạy cuối giữ nguyên mã nguồn suốt lint, typecheck, build và test. Devkit hiện không tìm được RCA trong thư mục con theo tên task có dấu gạch chéo, và không chấp nhận thứ tự commit test của F1 trên nhánh tích hợp. Ngoại lệ test-first chỉ áp cho lịch sử kế thừa, không thay kết luận của gate RCA. Chưa SHIP hoặc dispatch video production.

Job dựng tay cũ thiếu lease được rà lại tại cbf88cc và 8a50239. Studio/worker xác nhận GitHub run cũ đã kết thúc trước khi tiếp quản, scheduler bỏ qua bản nguồn còn thuộc job đó. Reviewer đã đóng cả bốn lỗi ban đầu. Các lượt production vẫn chờ SHIP.
