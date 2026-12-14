---
name: ai-role-models
description: "Chủ kênh chốt 6/12/2026 — writer = Gemini 4 Carbon medium (văn hay), Opus = director kiêm author; dự phòng phải là NGUỒN khác (Antigravity), không phải model khác cùng gói"
metadata:
  node_type: memory
  type: user
  originSessionId: ce85122f-3b14-4821-8287-1f88da993f57
  modified: 2026-12-13T15:21:17.562Z
---

Chủ kênh 6/12/2026: "gemini model cao nhất viết truyện văn phong rất hay nên tao mới để nó làm writer, còn opus làm director kiêm author". Hai mức suy nghĩ "medium là đủ".

Cấu hình trong DB (đổi được ở Studio): `crew_overrides.writer` = gemini-cli `gemini-4-carbon-medium` → gemini-cli `claude-opus-5-5-medium` (Opus qua gói Google/Antigravity) → claude-cli `opus`. `ai_routing` mọi việc = claude-cli `opus` → gemini-cli `claude-opus-5-5-medium` → codex-cli `gpt-6.2-astra` → anthropic API.

**Why:** Opus/Sonnet/Haiku chung hạn mức gói Claude, các model Codex chung hạn mức gói ChatGPT — xếp model khác CÙNG gói làm dự phòng là vô nghĩa ("hết quota thì cũng dùng được model nào nữa đâu"). Antigravity (gói Google) có Gemini 4 + Claude Opus/Sonnet 5.5 với hạn mức riêng. Bảng cũ (Opus → gpt-6-luna) khiến 491 lượt viết rơi xuống luna.
**How to apply:** không đặt lại Haiku/luna/Gemma làm model viết; không gợi ý Sonnet thay Opus cho director. Câu "sonnet 5.5" của chủ kênh nói về subagent dk-builder (đã là Sonnet 5.5 qua alias `sonnet`), không phải pipeline. Liên quan [[pipeline-overhaul-2026-12]].

- 13/12/2026 chủ kênh: KHÔNG dùng Opus viết truyện ("tự nhiên lấy opus chi tốn mớ tiền") — writer chain = Gemini neon-high → Gemini carbon-medium → Codex (đã sửa crew_overrides). Gemini qua Antigravity CLI có HẠN MỨC RIÊNG, khác trang usage Gemini web. Muốn thử model viết local (Ollama, RTX 3060 12GB, model ở ổ D), chấp nhận viết chậm, miễn ~22h có truyện.
- 13/12 khuya (THAY quyết định "Gemini chỉ writer" bên dưới): chủ kênh chốt bảng phân bổ mới, "theo đúng bảng" dù đã được nhắc Gemini chung kho hạn mức với Writer. Chính: Director/Story Architect/Outline/Hook/Script Doctor = Opus (dự phòng Astra); Story Bible = Sonnet→Gemini; Writer = Gemini→Gemini→Codex (giữ); Fact Check = Gemini→Codex; Summary = Gemini→Sonnet; SEO = Codex→Gemini; Film Director + Film Editor = Astra→Opus (Astra xuyên suốt); Technical Editor (timeline) = Codex→Sonnet; Voice = local VieNeu, Video QC = giữ cấu hình hiện có — cả hai KHÔNG fallback cloud. Yêu cầu kèm: tách routing key từng việc, bỏ Opus khỏi tác vụ phụ, web hiển thị đúng backend, thống kê lượt/token/chi phí/GPU/thời gian theo việc. Task devkit AI-ROLE-ROUTING. Chốt thêm 13/12: Director = đạo diễn chuyện đời (life-director), Film Director = storyboard lịch sử, Film Editor = cửa sổ + cold open, Technical Editor = sửa EDL theo QC; Script Doctor chỉ VIẾT LẠI dùng Opus, CHẤM giữ Codex; bỏ hẳn tuyến API trả phí (hết gói thì chờ lượt); Voice mọi kênh chỉ VieNeu (bỏ ivoi/Gemini TTS); QC = Qwen3-VL-2B + Whisper CPU giữ nguyên.
- 13/12 tối (đã bị thay): chủ kênh chốt Gemini CHỈ dùng cho DUY NHẤT vai writer (không đưa Gemini lên vai khác dù hạn mức tuần còn ~92%); than "gì cũng opus tiền đâu chịu nổi" → giảm Opus ở các vai khác; trang web hiển thị AI theo vai bị sai so với thực tế (đang dò). Số liệu 12/12: story Opus 170 + GPT 104, writer Opus 45 + Codex 22, Gemini 0 lượt.
- 13/12: Gemini web (còn ~98%) KHÔNG dùng tự động được (Gemini CLI cá nhân bị Google khai tử → chỉ Antigravity, kho riêng nhỏ). Đã từ chối tự động hoá Gemini web (vi phạm ToS, rủi ro khoá tài khoản). Chủ kênh chọn giữ nguyên chuỗi Writer; khi chán thì tự dán truyện vào tay (chưa làm nút "Viết bằng Gemini web").
