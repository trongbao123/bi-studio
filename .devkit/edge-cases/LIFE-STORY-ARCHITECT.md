# Edge Cases — LIFE-STORY-ARCHITECT

- branch: feat-LIFE-STORY-ARCHITECT
- created_at: 2026-12-10T17:03:29Z
- taxonomy: docs/quality/edge-cases.md (10 class)

## Inputs / Outputs / State transitions / External calls

- Input: chapter (title, outline, storyBible | null, content), series, mode start/continue/finish, môi trường Vercel/ngoài.
- External: 2 lượt generateJson Architect (tuyến story-architect), 1 lượt Doctor/vòng (tuyến critic), Script Editor.
- Output: chapters.story_bible, chapters.openingGate, crew_jobs (story-architect, critic).
- State: story_bible null → object (một lần); openingGate pending/blocked/null.

## Cases

| # | Case (input/state cụ thể) | Hành vi kỳ vọng | Class | Ưu tiên | Đã có test? |
|---|---------------------------|-----------------|-------|---------|-------------|
| 1 | start, storyBible=null, ngoài Vercel | 2 lượt Architect, lưu bible trước Writer | null | P1 | Có — life-architect.test, service.test (start) |
| 2 | start, storyBible=null, trên Vercel | không gọi Architect, viết kiểu cũ | null | P1 | Có — life-architect.test (Vercel → null, không gọi AI); service.test (không hồ sơ → prompt cũ) |
| 3 | continue/finish chương cũ storyBible=null | viết/chấm như cũ, Doctor ghi "bỏ đối chiếu hồ sơ" | null | P1 | Có — service.test (Doctor bỏ đối chiếu), life-doctor.test |
| 4 | bible 4 hồi / 2 twist / setupAct=revealAct / 9 nhân vật / clue plant>reveal | zod refine lỗi | boundary | P1 | Có — life-bible.test |
| 5 | bible đúng 5 hồi, 3 twist setup<reveal, 8 nhân vật | parse OK | boundary | P2 | Có — life-bible.test |
| 6 | Doctor điểm cuối 80 / 79 / 70 / 69 | 80 qua; 79 & 70 qua + warning; 69 blocked; <80 ở lượt chưa cuối → Editor sửa | boundary | P1 | Có — script-critic.test, service.test |
| 7 | breakdown trục vượt trần (plot=25) hoặc âm | kẹp [0, trần]; tổng ≤100 | boundary/type | P1 | Có — life-doctor.test |
| 8 | breakdown là số thực 14.6 | làm tròn, kẹp | type | P2 | Có — life-doctor.test |
| 9 | 5 hướng hoà tổng điểm | chọn theo logic → chiều sâu → index nhỏ | boundary | P2 | Có — life-bible.test |
| 10 | cả 5 hướng dính mô-típ cấm | vẫn chọn hướng tổng cao nhất | boundary | P2 | Có — life-bible.test |
| 11 | 1 hướng sạch điểm thấp hơn hướng dính mô-típ | chọn hướng sạch | boundary | P2 | Có — life-bible.test |
| 12 | web + daily cùng start, bible đã được bên kia lưu | update isNull trả 0 dòng → đọc lại bible đã lưu, không ghi đè | concurrency | P1 | Có — life-architect.test |
| 13 | start lại khi đã có bible (liferewrite xoá content) | không gọi Architect, giữ bible | idempotency | P1 | Có — life-architect.test, service.test (continue) |
| 14 | lượt 1 Architect OK, lượt 2 ném lỗi thường | bible null, job fail, viết kiểu cũ | partial failure | P1 | Có — life-architect.test |
| 15 | Architect ném QuotaExhaustedError | job fail, bible null, Writer viết tiếp kiểu cũ (không dừng daily) | partial failure | P1 | Có — life-architect.test |
| 16 | Writer lỗi sau khi bible đã lưu | bible giữ nguyên ở lần sau | partial failure | P1 | Gián tiếp — service.test (thứ tự Architect → Writer), life-architect.test (đã có hồ sơ thì không dựng lại) |
| 17 | Doctor hết quota | gate pending (không blocked) | partial failure | P1 | Có — script-critic.test, service.test |
| 18 | Doctor lỗi khác / JSON hỏng | gate blocked + cảnh báo | partial failure | P2 | Có — script-critic.test, service.test |
| 19 | văn có "nước mắt tuôn như mưa" ở đoạn 7, điểm 85 | issue đoạn 7 "[sáo]", vẫn gửi Editor | unicode | P2 | Có — life-doctor.test, script-critic.test |
| 20 | câu sáo dạng NFD / viết hoa | vẫn bắt | unicode | P2 | Có — life-doctor.test |
| 21 | lịch sử finish | Critic ngưỡng 75, lý do nguyên văn cũ | regression | P1 | Có — service.test, script-critic.test |
| 22 | bible text vượt trần ký tự | cắt ở LIFE_BIBLE_TEXT_MAX_CHARS | scale | P2 | Có — life-bible.test |
| 23 | Doctor trả issue para trùng / ngoài biên, trùng đoạn với lint | lọc ngoài biên, gộp cùng đoạn | ordering | P2 | Có — life-doctor.test |
| 25 | storyBible.sourceKey lệch title+outline hiện tại | start sinh lại; continue/Doctor bỏ hồ sơ | state | P1 | Có — life-bible.test, life-architect.test |
| 26 | liferewrite xong, gate blocked | giữ draft, Telegram, không approved | state | P1 | Có — pipeline/life-rewrite.test |
| 27 | prompt Architect | có lifeEnding(n), LIFE_ACTS, Người kể, lifeAvoid, tropes cấm, ràng buộc refine | regression | P2 | Có — life-bible.test |
| 28 | Doctor trả score=95 nhưng breakdown tổng 72 | dùng 72 | type | P1 | Có — life-doctor.test |
| 29 | 3 lượt chấm: 75 → 78 → 82 | lượt 3 được chấm, qua | boundary | P2 | Có — script-critic.test, service.test |
| 24 | prompt Writer có bible | `system` bằng bản không bible; không còn dòng "tự lên (trong đầu" | regression | P1 | Có — life-bible.test, service.test |

## Verification plan

P1+P2 → test ở life-bible.test, life-architect.test, life-doctor.test, script-critic.test, service.test (xem brief mục 7). VERIFY: reviewer đối chiếu diff với bảng này.
