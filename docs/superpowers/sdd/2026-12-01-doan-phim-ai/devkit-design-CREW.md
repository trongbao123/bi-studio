# Design Brief — CREW

- branch: feat-CREW
- created_at: 2026-12-01T16:39:07Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Nguồn đã chốt với chủ kênh: docs/superpowers/specs/2026-12-01-doan-phim-ai-design.md (spec) + docs/superpowers/plans/2026-12-01-doan-phim-ai.md (plan 23 task, test cụ thể từng task).
- Actor: pipeline (GitHub Actions) chạy các vai AI; chủ kênh xem/duyệt trên Studio.
- AC-1 Given sổ nhân sự, When đọc ROSTER, Then đủ 28 vai, mỗi vai đủ 10 trường; đổi chuỗi AI của vai qua app_settings crew_overrides.
- AC-2 Given video được dựng, When Film Editor chạy, Then có EDL đã kẹp theo phong cách kênh; EDL hỏng → dựng như hằng số cũ, video vẫn ra.
- AC-3 Given video dựng xong, When QC, Then QC máy luôn chạy + Gemini chấm theo trọng số; quyết định hybrid: ≥90 tự đăng, 80–89 Chờ duyệt, <80 sau 2 vòng sửa → held; QC AI skip → Chờ duyệt.
- AC-4 Given video đăng ≥48h, When Analyst chạy, Then điểm rơi retention ánh xạ về shot, quy tắc trial/active/retired theo số liệu.
- AC-5 Given Studio, When mở /studio, Then thấy ai đang làm gì, Chờ duyệt, nút thắt, bản tin; trang video có dòng công việc theo người.
- Behavior giữ nguyên: video tạo trước tính năng (không có qc) giữ autoPublishEligible cũ; routing AI theo task cũ không đổi khi không truyền routes.
- Giả định: Gemini CLI gói Pro chưa có → đường API key; YouTube Analytics cần chủ kênh kết nối lại (thêm scope).

## 2. Reuse

Lệnh: grep RouterProvider/Tracker/editor.ts/historyQc/qc.ts/buildRenderManifest/pushKernel/notify (dò bằng agent Explore 1/12/2026).
- Reuse: RouterProvider (chuỗi AI + dự phòng + QuotaExhaustedError), Tracker (mẫu ghi tiến độ không làm hỏng render), editor.ts (mẫu vòng phản biện), historyQc + qc.ts (QC máy), kaggle.ts pushKernel/createDataset/waitKernel, notify.ts Telegram, Select + BrandIcon UI.
- Extend: TextRequest thêm routes; render-timeline/scene-* nhận tham số EDL; autoPublishEligible thêm điều kiện qc.
- Tạo mới: src/lib/crew/* (roster, edl, qc-score, analyst, lessons, stats, research), pipeline/crew/* (film-editor, revision, colorist…), bảng crew_jobs/crew_lessons, trang src/app/studio/*.

## 3. Algorithm & data structure

- Phương án A: EDL là mảng shot theo thứ tự đạo diễn (Map shotId → shot để kẹp O(n)); Editor/QC chia cửa sổ ~600 giây, mỗi cửa sổ một lượt AI; vòng sửa chỉ dựng lại shot có issue (Map shotId → issues). Video 90 phút ≈ 1.300 shot, 9 cửa sổ; 10× vẫn tuyến tính.
- Phương án B: một lượt AI cho cả video (EDL toàn bộ, QC toàn bộ) và dựng lại cả video khi trượt QC — đơn giản hơn nhưng vượt ngữ cảnh/độ chính xác mốc với video dài và tốn gấp nhiều lần thời gian render.
Chọn: A — tuyến tính theo số shot, mốc QC chính xác hơn trên cửa sổ ngắn, vòng sửa không dựng lại cả video.
Evidence: https://ai.google.dev/gemini-api/docs/video-understanding 2026-12-01 · src/lib/story/editor.ts:polishOpening · pipeline/history-render.ts:pickSceneRenderer

## 4. Architecture & pattern

- Phương án A: điều phối tất định bằng code; mỗi vai = hàm thuần/bước có schema zod vào/ra, chọn AI qua chuỗi của vai; renderer cố định thực thi EDL. Thêm 1 vai mới: 1 dòng ROSTER + 1 file pipeline/crew/<vai>.ts + 1 chỗ gọi.
- Phương án B: Executive Producer LLM tự giao việc cho agent (agent loop) — linh hoạt nhưng khó đoán, tốn quota, khó gỡ lỗi; spec đã loại.
Chọn: A — spec §4 chủ kênh chọn; giữ pipeline đang chạy, đo được từng vai.
Evidence: src/lib/ai/index.ts:RouterProvider · pipeline/progress.ts:Tracker
Symbol mới: CrewRole/ROSTER (src/lib/crew/roster.ts, thuần, client dùng được) → crewRoutes (overrides.ts) → RouterProvider; CrewRecorder (pipeline/crew.ts) ghi crew_jobs; edlSchema/clampEdl (src/lib/crew/edl.ts) ← runFilmEditor (pipeline/crew/film-editor.ts) → renderer; scoreVideo/decide (src/lib/crew/qc-score.ts) ← runQcAndRevise (pipeline/crew/revision.ts). Phụ thuộc một chiều: pipeline → src/lib/crew → src/lib/ai.

## 5. Performance & scale

- Cửa sổ AI ~600 giây (≤ 10 lượt/video 90 phút); proxy QC 480p cắt theo cửa sổ.
- Vòng sửa tối đa 2, chỉ dựng shot đổi; chuyện đời dựng đoạn sửa bằng CPU (không thêm kernel Kaggle).
- crew_jobs index (video_id), (role, started_at); output jsonb cắt ≤ 200 KB.
- Ghi crew_jobs lỗi chỉ cảnh báo; mọi vai mới log ⏱.

## 6. Scope

- src/lib/crew/**
- src/lib/ai/**
- src/lib/youtube.ts
- src/lib/youtube-analytics.ts
- src/lib/story/**
- src/lib/nav.ts
- src/lib/meta-rules.ts
- src/db/schema.ts
- drizzle/**
- pipeline/**
- kaggle/**
- src/app/studio/**
- src/app/videos/**
- src/components/crew/**
- scripts/make-transition-masks.mjs
- docs/superpowers/**
- HANDOFF.md
- .github/workflows/**

File mới:
- src/lib/crew/** — sổ nhân sự, EDL, chấm QC, Analyst, bài học, thống kê, research (thuần); không gộp vào src/lib/ai vì đó là tầng gọi model, crew là nghiệp vụ đoàn phim
- pipeline/crew.ts — CrewRecorder ghi crew_jobs; không gộp vào progress.ts vì Tracker ghi videos.progress (màn flow cũ), khác bảng/khác vòng đời
- pipeline/crew/** — các vai chạy trong pipeline (film-editor, revision, analyst-job, research-job, colorist, retention-editor, video-artist, daily-brief); không gộp vào history-render.ts/render.ts vì dùng chung cho 2 kênh
- pipeline/qc-machine.ts — QC máy gộp; không gộp vào qc.ts vì qc.ts giữ API cũ của chuyện đời, file mới gom thêm đứng hình/mất tiếng/rè
- pipeline/qc-proxy.ts — tạo proxy + cửa sổ cho QC AI; không gộp vào qc-machine vì khác trách nhiệm (chuẩn bị đầu vào AI)
- pipeline/history-transitions.ts — ghép cảnh có chuyển cảnh; không gộp vào history-render.ts vì file đó đã dài
- pipeline/sfx-library.ts — kho SFX cache; không gộp vào sfx.ts vì sfx.ts là sinh tiếng tổng hợp
- pipeline/assets/transitions/** — texture mặt nạ mực/khói; tài nguyên, không gộp vào code vì là ảnh nhị phân
- pipeline/fixtures/qc/** — log ffmpeg mẫu cho test; không gộp vào file test vì dài
- kaggle/audioldm/** — kernel AudioLDM2; không gộp vào kernel khác vì mỗi kernel một môi trường GPU riêng
- src/lib/ai/gemini-video.ts — Gemini xem video (CLI/Files API); không gộp vào gemini.ts vì gemini.ts là text
- src/lib/youtube-analytics.ts — retention/CTR; không gộp vào youtube.ts vì youtube.ts là OAuth + upload
- src/app/studio/** — các trang Đoàn phim; không gộp vào trang cũ vì là khu vực điều hướng mới
- src/components/crew/** — component UI đoàn phim; không gộp vào components/flow vì flow theo bước kỹ thuật
- drizzle/0012_crew.sql — migration bảng crew; không gộp vào migration cũ vì migration bất biến
- drizzle/0013_video_review.sql — migration trạng thái duyệt; không gộp vào 0012 vì task khác, review riêng
- scripts/make-transition-masks.mjs — sinh texture chuyển cảnh một lần; không gộp vào pipeline vì chạy tay một lần
- docs/superpowers/specs/2026-12-01-doan-phim-ai-research-tools.md — kết luận spike công cụ research; không gộp vào spec chính để spec gọn
- docs/superpowers/specs/2026-12-01-doan-phim-ai-spikes.md — kết luận spike mô hình âm thanh/hình; không gộp vào spec chính để spec gọn

Non-goals: kênh main; agent LLM tự điều phối; Grok video; trình kéo-thả đổi pipeline; mua AI mới; chạy migration lên DB production từ máy (áp khi build Vercel).

## 7. Risk & verification

- Invariant: Editor/QC/Research không đổi lời kể (chỉ Writer + Fact Checker); tổng thời lượng video = giọng đọc ± 2 giây; video tạo trước tính năng giữ luồng đăng cũ.
- Trust boundary: JSON từ AI là input không tin cậy → zod + kẹp (clampEdl, kẹp điểm QC); token gói (Claude/Codex/Gemini/Grok) chỉ trong secret; server action duyệt/trả về chỉ cho người đã đăng nhập Studio (middleware hiện có).
- Failure mode: hết quota giữa chừng → dự phòng theo chuỗi vai, cửa sổ QC thiếu = skip → Chờ duyệt; vòng sửa tệ hơn → giữ bản điểm cao nhất; ghi DB lỗi không làm hỏng render; Kaggle bận → không thêm kernel cho vòng sửa.
- Test strategy: test đơn vị theo plan từng task (bảng quyết định QC, kẹp EDL, cửa sổ, issuesToShots, vòng đời quy tắc, findDrops); ffmpeg thật cho chuyển cảnh; chạy thật 1 video mỗi kênh (Task 23).
- UX/vận hành: trang Studio có trạng thái loading/empty/error; mobile 390 px không tràn; Telegram khi QC AI skip, held, bản tin ngày; rollback = tắt vai qua crew_overrides / policy auto.
