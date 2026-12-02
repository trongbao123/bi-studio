# SDD ledger — plan: docs/superpowers/plans/2026-12-01-doan-phim-ai.md
Spec: docs/superpowers/specs/2026-12-01-doan-phim-ai-design.md
Worktree: C:/Users/admin/ma-ton-studio-feat-CREW (branch feat-CREW), node_modules = junction tới repo chính (gỡ bằng `cmd /c rmdir` trước khi xoá worktree)

## Pre-flight scan
| Cặp/Task | Chia sẻ | Phát hiện |
|---|---|---|
| T1→T5,T9,T17,T18,T20 | crewRoutes/Route[] | khớp |
| T2→T3,T11,T14,T16,T21,T22 | CrewRecorder, crewJobs, crewLessons | khớp |
| T4→T5,T6,T7,T11,T20 | Edl, clampEdl, defaultEdl, CHANNEL_STYLE | khớp |
| T5↔T15 | lessons | T5 nhận chuỗi `lessons` từ ngoài; T15 cấp lessonsFor → khớp |
| T6,T11 | history-render.ts | tuần tự, T11 thay historyQc flow bằng runQcAndRevise |
| T8→T10,T11 | MachineQc | khớp |
| T9→T10,T11 | QcWindowVerdict, QcIssue | khớp |
| T12↔T21 | src/app/studio/actions.ts | T12 tạo, T21 thêm hàm → khớp |
| T13→T14 | retentionCurve | khớp |
| T9 step1 | spike Gemini CLI cần chủ kênh đăng nhập gói Pro (chưa có) | Ruling dưới |
| T2,T12 | chạy migration lên Supabase | Ruling dưới |
| Mỗi task tự nhất quán | đã đọc 23 task: file tạo/sửa khớp test | không thấy mâu thuẫn nội bộ |

Ruling: T9 spike Gemini CLI hoãn tới khi chủ kênh có gói Pro; code làm cả 2 đường, `qc.models` mặc định giữ gemini-cli trước (không có GEMINI_OAUTH_CREDS thì RouterProvider tự bỏ qua) — chi phí nếu sai: 1 lần đổi thứ tự sau spike.
Ruling: implementer KHÔNG chạy migration lên DB production; migration áp khi build Vercel sau merge (scripts/migrate.mjs) — chi phí nếu sai: migration lỗi lộ ra lúc deploy, xử lý trước merge bằng chạy thử trên DB tạm nếu cần.
Ruling: T23 merge+push main coi như chủ kênh đã đồng ý ("tiến hành full đi"), vẫn chạy review đối kháng trước.

## Tasks
Task 1: dispatched (BASE 59d87af, implementer a0910eb51131c761a, sonnet)
Ruling: chủ kênh yêu cầu dùng bộ devkit → design brief .devkit/design/CREW.md (check ✅); từ Task 2: implementer = devkit-core:dk-builder (model sonnet), reviewer theo task = devkit-core:dk-reviewer (model sonnet/opus theo rủi ro); cuối: verify.sh + dk-reviewer evidence (new-review.sh) + finish-task.sh. Task 1 đã giao general-purpose trước khi đổi → review bằng dk-reviewer.
Task 1: implemented cabe96c (DONE). Review dispatched dk-reviewer opus (afa298c4a1493482d). Note: devkit model gate bắt dk-reviewer = opus.
Task 1 review: spec ✅, Important 1 (overrides.ts dup provider list + route parsing), Minor 2-5.
Ruling: Minor 2 (roleEnabled tắt được vai bắt buộc như qc) trái spec §5.1 (chỉ vai optional bật/tắt) → đưa vào fix loop như lỗi spec — rẻ, chi phí nếu sai: không.
Task 1: minor (deferred): routes:[] rơi về chuỗi story (index.ts:147) — Task gọi crewRoutes phải kiểm rỗng
Task 1: minor (deferred): test "no routes" không kiểm thứ tự chuỗi story; typo "com req.routes"
Task 1: minor (deferred): video-artist tools chưa ghi LTX-Video + trần K=0
Task 1: fix round 1 dispatched → 19a027f; re-review addc4629e551f40e9
Task 1: fix round 1/5 (2 addressed, 0 open; commits cabe96c..19a027f)
Task 1: minor (deferred): overrides.ts:30 boolean ternary → override === true
Task 1: complete (commits 59d87af..19a027f, review clean)
Task 2: dispatched BASE 19a027f
Task 2: implemented 97af63e; review afe2a25b7ad775b1d
Task 2 review: spec ✅, Important: capOutput có thể ném từ done() → fix round 1 (kèm 3 minor rẻ: sort id, test thừa, comment no-FK). Lưu ý: migrate.mjs chạy trước next build trên Vercel → merge main = áp 0012 lên Supabase (additive).
Task 2: fix round 1/5 (1 addressed + 3 minor addressed, 0 open; commits 97af63e..51042ac)
Task 2: complete (commits 19a027f..51042ac, review clean)
Task 3: dispatched BASE 51042ac
Task 3: implemented 5b60993 (concerns: script-editor not wired, render.ts/compile.ts chuyện đời not wired, no tests for history-script/youtube jobs)
Task 3 review: spec ❌ (G7 chuyện đời chưa gắn), Important: director job kẹt running khi voice lỗi.
Ruling: script-editor gắn tại src/lib/story/service.ts writeChapterStep (ngoài file list brief nhưng là nơi gọi thật; spec cần vai) — chi phí nếu sai: thêm 1 file chạm.
Task 3: minor (deferred): writer/fact-checker cùng mốc thời gian (history-script.ts:632); job.done trước notify (youtube.ts:845); TSDoc lệch chỗ history-render.ts:203; 2 hàm buildHistoryVideo trùng tên; thiếu test job writer/seo/graphic/channel-manager
Task 3: fix round 1/5 (4 addressed, 0 open; commits 5b60993..43e5734)
Task 3: minor (deferred): render.ts:1579 summary "Thumbnail AI vẽ" sai khi lùi về ảnh đầu; service.ts script-editor chưa test; nhánh episode (episodeChapters>0, chỉ kênh main) chưa gắn — ngoài luồng 2 kênh chủ lực
Task 3: complete (commits 51042ac..43e5734, review clean)
Task 4: dispatched BASE 43e5734
Task 4: implemented 70b8456
Task 4 review: spec ❌ — Critical kind/route mất → mood sai; Important: music/sfx thiếu → [], clamp đổi hành vi chuyện đời, transition seconds không trần, coldOpen rò sang chuyện đời. Fix round 1 gồm cả minor.
Ruling: lịch sử maxNonCutPerMinute=3 (spec "không loè loẹt"); chuyện đời crossfade không tính vào trần, trần dip_black 3; chuyện đời pace normal [8,12]; trần chuyển cảnh 1.2 s lịch sử/1.0 s chuyện đời và ≤40% shot — chi phí nếu sai: chỉnh số sau khi QC đo.
Ruling: shotIdOf rộng 4 ("s0012") — cập nhật mọi chỗ ví dụ "s012" trong plan coi như minh hoạ.
Task 4: fix round 1/5 (9 addressed, 1 new open — coldOpen shotIds trùng; commits 70b8456..2313c63)
Ruling: thứ tự shotIds cold open giữ theo AI (dựng trailer có chủ ý), chỉ khử trùng.
Task 4: fix round 2/5 (1 addressed, 0 open; commits 2313c63..94e30e8)
Task 4: minor (deferred): hold camera 1.0→1.02 vs scene-art hằng 1.02 (quyết định có chủ ý)
Task 4: complete (commits 43e5734..94e30e8, review clean)
Task 5: dispatched BASE 94e30e8
Chủ kênh 2/12: chặn đăng video #10000 → đã đặt status failed + lý do (DB Supabase).
Ruling: tăng tốc theo yêu cầu chủ kênh (đi ngủ) — review task N chạy song song implementer task N+1 khi khác file; gộp task UI 21+22 và task vai phụ 19+20 nếu hợp lý; vẫn review đủ các task lõi 5–12.
Task 5: implemented 5ea2119; Task 6 dispatched in parallel BASE 5ea2119
Task 5 review: blocked — patchEdl vượt trần non-cut; music/sfx cửa sổ không bị cắt theo cửa sổ. Fix round 1 kèm minor (giữ EDL cũ khi patch lỗi, dừng sau quota, bỏ gọi rỗng, schema lỏng).
Task 5: minor (deferred): import @/../pipeline/text từ src/lib/crew/prompts (tiền lệ life-director dùng ../../../pipeline); prompt cold-open ~40k token/video
Task 5: fix round 1/5 (2 Important + 2 minor addressed, 0 open; commits 5ea2119..39e8463)
Task 5: minor (deferred → Task 11): patchEdl reclamp nên ưu tiên cắt shot vừa vá, giữ shot cũ đã duyệt; trả fixes của clamp. Cold-open lịch sử vẫn gọi sau quota (1 lượt thừa). defaultsForWindow không cắt nhạc mặc định theo cửa sổ.
Task 5: complete (commits 94e30e8..39e8463, review clean)
Task 6: implemented afb9b80; review + Task 7 dispatched in parallel (BASE afb9b80)
Task 6 review: BLOCKED — C1 zoompan d=frames làm thẻ chữ trắng/bản đồ đứng hình (cả với defaultEdl); C2 join encode lại toàn video mỗi chuyển cảnh; I1 Film Editor lỗi hạ tầng làm hỏng cả video; I2 mực/khói không động; I3 thiếu test default; I4 tầng phụ thuộc. Fix round 1 dispatched (Task 7 chạy song song — dặn chỉ add file của mình).
Task 7: implemented 9d90709
Task 7 review: BLOCKED — defaultEdl chuyện đời làm ảnh đầu đứng yên (zoom 0); Film Editor lỗi hạ tầng làm hỏng render; thiếu ⏱; cache clip CPU không theo EDL.
Ruling: sửa tận gốc — defaultEdl("chuyen-doi") tái tạo vòng MOTIONS + ZOOM 0.06; runFilmEditor không bao giờ ném vì hạ tầng (loadCrewOverrides trong try). Task 7 được sửa edl.ts nhánh chuyen-doi.
Task 6: fix round 1/5 (C1,C2,I1,I3,I4 addressed; I2 chroma open; commit 5d7534c)
Task 6: minor (deferred): body sau chuyển cảnh encode lại toàn cảnh (terrain crf19→20, 1 lần nén thêm) — chấp nhận, tuyến tính
Task 7: fix round 1/5 (4 addressed; 2 new Important: edl.json cache không khoá theo shot list, EDL fallback bị lưu như bản chính; commit 7a49a8e) → round 2 dispatched
Task 6: phát hiện: drawbox w theo thời gian KHÔNG động trên ffmpeg này → vệt đỏ thẻ chữ đứng yên/lệch chữ (đúng lỗi thấy ở video #10000) — cần task sửa scene-card (ghi vào Task 23 / thêm việc)
Task 6: fix round 2/5 (chroma threshold addressed; new Important: chroma lum(X,Y) không co toạ độ → mask màu lệch; commit d3b25b7) → round 3
Task 7: fix round 2/5 (2 addressed, 0 open; commit 1a0ad1d)
Task 7: minor (deferred): cache EDL hỏng nội dung vẫn dùng (bỏ cache khi clampEdl fixes>0)
Task 7: complete (commits afb9b80..1a0ad1d xen kẽ Task 6: 9d90709,7a49a8e,1a0ad1d; review clean)
Task 8: dispatched (song song Task 6 round 3)
Task 6: fix round 3/5 (1 addressed, 0 open; commit 274a82f)
Task 6: complete (commits 39e8463..274a82f: afb9b80,5d7534c,d3b25b7,274a82f; review clean)
Ruling: chạy song song implementer Task 9 (gemini-video, qc-proxy, cli.ts) với Task 8 (qc-machine, qc.ts, history-render) — file tách biệt, stage file tường minh; chi phí nếu sai: xung đột index → thử lại. Lý do: chủ kênh yêu cầu tăng tốc.
Task 8: implemented 9ec9de3
Task 8 review: blocked — freeze d=2 báo nhầm bản đồ; phụ đề ghép theo thứ tự; thiếu test; chưa chạy video thật. Ruling: freeze d=8 (như qc.ts cũ), drift ghép theo thời gian gần nhất; chạy thử 5 phút video #10000.
Task 9: implemented 3edf96b
Task 9 review: blocked — proxy thiếu 1fps, -ss sau -i, issue không kẹp theo cửa sổ, quota API không map, JSON sai hình coi như sạch. Fix round 1 dispatched.
Task 8: fix round 1/5 (1,3,4 addressed; 2 partial; commit aaef5c0). Ruling: thêm limiter true-peak (≤−1 dBTP) vào trộn âm lịch sử (+ chuyện đời nếu cần) trong Task 8 round 2 — QC máy phát hiện +0.2 dBTP thật, nếu không mọi video lịch sử trượt QC.
Task 9: fix round 1/5 (5 addressed, 0 open; commit d2c83a3)
Task 9: minor (deferred): GEMINI_VIDEO_MODEL đọc lúc load module (trước loadSecrets); test xoá env chưa cô lập DATABASE_URL; CLI --include-directories chờ spike
Task 9: NOTE cho Task 11: caller phải bắt RouteUnavailableError/QcShapeError/lỗi thường → cửa sổ "skipped"
Task 9: complete (commits 3edf96b, d2c83a3; review clean)
Task 10: dispatched
Task 8: fix round 2/5 (3 addressed; new Important: cold open alimiter 0.95 vượt −1 dBTP; commit c0cf967) → round 3
Task 10: implemented 50ef781
Task 10 review: blocked — skip-all trả score=technical thay vì null; auto+skip → approval trái §8.4.
Ruling: policy auto = hành vi hôm nay (không có hàng chờ duyệt): skip/partial + machinePass → publish; hybrid/approve giữ skip → approval. light_fix tính là 1 vòng sửa. reject = trạng thái cuối, Task 11/12 ánh xạ sang held + lý do + Telegram.
Task 8: fix round 3/5 (2 addressed, 0 open; commit 624865f)
Task 8: complete (commits 9ec9de3, aaef5c0, c0cf967, 624865f; review clean)
Task 10: fix round 1/5 (2 addressed, 0 open; commit 31ee633)
Task 10: complete (commits 50ef781, 31ee633; review clean)
Task 11: dispatched (song song Task 13)
Task 13: implemented 69b652d
Task 13 review: blocked — CTR impressions có thể không có ở Analytics v2 (cần Reporting API); callback OAuth không xoá cờ reconnect. Ruling: xác minh docs; nếu không hỗ trợ → CTR qua Reporting API reach report (job 1 lần/kênh).
Task 13: fix round 1/5 (2 addressed; new Important: CTR chỉ lấy 1 dòng/nhiều dòng mỗi video, test callback rò mock; commit 21ce295) → round 2
Task 11: implemented 2ba08d1 (chuyện đời chưa nối)
Task 11 review: BLOCKED — C1 ghi đè file nên "giữ bản tốt nhất" vô hiệu; I2 lệch mốc cold open; I3 QC máy trượt không định vị → revise lọt ra; I4 chọn bản không ưu tiên machinePass; I5 lỗi trong vòng sửa làm mất video. Fix round 1 (lịch sử).
Ruling: tách nối chuyện đời thành Task 11b (sau khi Task 11 sạch) — reviewer ước ~500 dòng; spec G7 bắt buộc.
Task 13: fix round 2/5 (2 + 3 minor addressed; commit 66b05d1)
Task 13: minor (deferred): cache CSV lưu null khi lỗi 500; Map không giới hạn; 403 giữa phân trang trả thiếu
Task 13: complete (commits 69b652d, 21ce295, 66b05d1; review clean)
Task 14: dispatched (song song Task 11 fix)
Task 14: implemented 8663439 (concern: shotAt luôn unknown vì không lưu DirectorShot)
Task 14 review: BLOCKED — directorShots không lưu → map điểm rơi chết; skip bị coi đã phân tích; quota/[] đóng done; backlog không giới hạn.
Ruling: lưu directorShots {id,start,end,kind,narration≤120} trong output job film-editor (history-transitions.ts, render.ts) — Task 14 sửa; vòng sửa revision.ts thêm cùng trường → giao Task 11 sau khi xong vòng hiện tại. Backlog: 30 ngày, ≤5 video/kênh/lượt; đánh giá trial 1 lần/ngày.
TODO Task 11: film-editor job trong revision.ts ghi output kèm directorShots.
Task 11: fix round 1/5 (C1,I2,I3,I5 addressed; I4 partial; new Important disk; commit 9698c5f) → round 2 (+ directorShots trong revision.ts)
Task 14: fix round 1/5 (C2,I3-I6 addressed; C1 vượt capOutput). Ruling round 2: lưu thời gian cảnh dạng cột gọn trong output job director (helper compactDirectorShots), bỏ directorShots khỏi output film-editor; Task 11 bỏ yêu cầu directorShots trong revision.ts.
Task 11: fix round 2/5 (I4 + disk + 2 minor addressed; commits ab5f10d, 406ed87)
Task 11: minor (deferred): long.rN không xoá khi qcRound ném; coldopen<tag>.mp4 không xoá
Task 11: complete — lịch sử (commits 2ba08d1, 9698c5f, ab5f10d, 406ed87; review clean)
Task 11b: dispatched (BASE 52cb55f) song song re-review Task 14
Task 14: fix round 2/5 (addressed; commit 52cb55f)
Task 14: minor (deferred): EDL và director có thể khác lượt dựng → kiểm số shot bằng nhau; coldOpenSeconds chưa ghi
Task 14: complete (commits 8663439, b1ccc81, 52cb55f; review clean)
Task 16: dispatched (song song 11b)
Task 16: implemented 538ca6f
Task 16 review: blocked — bản tin không escape HTML → Telegram từ chối mà vẫn đánh dấu đã gửi. Fix round 1 (kèm minor).
!! Sự cố: 2 implementer song song cùng worktree làm lệch message commit: e5881a0 (msg Task16 fix) chứa diff Task 11b; 705fb94 (msg Task 11b) chứa diff Task 16 fix. Nội dung đúng, chỉ message sai. Ruling: từ giờ KHÔNG chạy 2 implementer song song (chỉ review song song); sửa message bằng rebase ở cuối nếu cần (ghi chú trong PR).
Task 11b: implemented (diff trong commit e5881a0 — message sai)
Task 16: fix round 1/5 (1 Important + 4 minor addressed; diff trong commit 705fb94 — message sai)
Task 16: complete (commits 538ca6f, 705fb94; review clean)
Task 11b review: BLOCKED — C1 baseline Kaggle dựng lại toàn bộ trên CPU vượt timeout 355'; I1 mux lại toàn bộ mỗi vòng; I2 encode lại nhóm không chuẩn hoá size/fps; I3 thiếu test tích hợp. Fix round 1 theo thiết kế cắt-ghép đoạn (chỉ nhóm lỗi + 1 lần encode nối, audio copy).
Chủ kênh 2/12: thêm Task 22b màn dựng chỉnh tay vào đợt này; nhân vật biết nói để thiết kế riêng sau.
Task 11b: fix round 1/5 (C1,I1,I2 addressed; I3 partial; new Important: encode 3 lần + không dọn cache nhóm; commit f7142ef) → round 2 (concat demuxer copy, dispose)
Ruling (chủ kênh: thêm agent): song song nhiều implementer, MỖI task một worktree riêng (crew-tNN, nhánh crew-tNN từ feat-CREW @ b89d35b), xong merge về feat-CREW — tránh đụng index git. Task 17, 18, 19, 21 dispatched song song với 11b.
Task 11b: fix round 2/5 (3 addressed; commit 9bc9bed)
Task 11b: minor (deferred): ranh giới nhóm không làm tròn theo khung (lệch ≤½ khung/mối nối)
Task 11b: complete (commits e5881a0(msg sai), f7142ef, 9bc9bed; review clean)
Task 12: dispatched in feat-CREW worktree (BASE 9bc9bed)
Task 18: implemented 557470f (crew-t18); review dispatched
Task 19: implemented c3f3df4 (crew-t19) — chưa đo spike, chưa nối alignedCues → yêu cầu đo WhisperX thật (1 kernel), DeepFilterNet/Real-ESRGAN CPU, nối nhánh lịch sử. TODO: nối alignedCues chuyện đời (render.ts) sau Task 12.
Task 21: implemented c3537d9 (crew-t21); chưa chụp màn được vì node_modules cũ (thiếu three/esbuild) → TODO: pnpm install ở repo chính lúc ít agent chạy, rồi chụp lại UI
Task 18 review: blocked — dùng OAuth kênh thay YOUTUBE_API_KEY (không cần secret mới). Fix round 1 + minor.
Task 17: ff5a7eb nối editScript nhưng ở mode start → yêu cầu chạy ở finish (cả kịch bản).
Task 21 review: blocked — I1 action không kiểm input; I2 cache cũ sau lưu; I3 thẻ thiếu AI hiện tại; I4 thiếu trường Trí nhớ; I5 hàng chờ ẩn. Fix round 1.
Task 17: implemented 7f169e4, ff5a7eb, 162c0e1 (crew-t17); review dispatched
Task 17 review: BLOCKED — Critical: đoạn lịch sử sửa không qua fact-check vẫn được lưu; Important: AI sửa cả đoạn không bị nêu, lệch chỉ số đoạn, lỗi thường trả warning null. Fix round 1.
Task 12: implemented 8f99b92 (feat-CREW) — CHƯA review
Task 18: fix round 1 e21c23b (crew-t18) — CHƯA re-review
CHECKPOINT 2/12 08:10: chủ kênh đổi máy. Ledger/brief/report chép vào docs/superpowers/sdd/2026-12-01-doan-phim-ai/ (tracked); patch dở crew-t19, crew-t21 ở wip/.

## Tích hợp handoff ngày 02/12

- Đã nhập các phần 12, 15, 17, 19, 20, 22, 22b vào `feat/CREW-resume`. Các mục cũ trong ledger ghi lịch sử trước tích hợp.
- Task 12 sửa trường hợp worker hết lease ghi đè ảnh bìa và trường hợp chuyển trạng thái dù thiếu file trong release. Task 20 đưa seed thực vào manifest và khóa cache của Video Artist.
- Task 22b đã kiểm nháp, undo/redo, rollback và dispatch không thành công trên fixture PostgreSQL. Hai worker dùng bundle gắn với asset hiện hành, khi nguồn cũ không còn thì Studio giữ chế độ xem.
- Kết quả prod, số khung hình nhận được, tình trạng runner và điều kiện SHIP được theo dõi ở checkpoint đầu HANDOFF.md.
