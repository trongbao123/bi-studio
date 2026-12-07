# Edge Cases — VIEW-ENGINE

- branch: feat-VIEW-ENGINE
- created_at: 2026-12-07T14:47:31Z
- taxonomy: docs/quality/edge-cases.md (10 class)

## Inputs / Outputs / State transitions / External calls

- Input: `CODEX_AUTH_JSON` (env + bản mã hoá trong `app_settings`), `videos.run_url`, `videos.progress`, `videos.duration_sec` (nhiều bản ghi/1 id YouTube), đường cong `retentionCurve` (0–100 điểm), biến `LIFE_RENDER_BUDGET_MINUTES`.
- State: video `queued → rendering → queued|failed|published`; lease `codex_refresh_lease` trống/đang giữ/hết hạn.
- External: GitHub Actions API (tra run, dispatch workflow), YouTube Analytics, OpenAI refresh token.
- Output: dòng `videos` cập nhật, khoá `yt_retention:*`, biểu đồ Studio.

## Cases

| # | Case (input/state cụ thể) | Hành vi kỳ vọng | Class | Ưu tiên | Đã có test? |
|---|---------------------------|-----------------|-------|---------|-------------|
| 1 | Hai job gọi `acquireCodexRefreshLease` cùng lúc, lease trống | Đúng 1 lần trả `true`, lần kia `false` | concurrency | P1 | codex-lease.test |
| 2 | Job giữ lease rồi chết, `expiresAt` đã qua 1ms | `leaseIsFree` = true, job khác giành được | state/time | P1 | codex-lease.test |
| 3 | Job không giành được lease, token trong DB vẫn cũ | Chờ tới khi DB có token mới hoặc khoá trống rồi giành; quá trần 25 phút thì ném lỗi, KHÔNG gọi bằng token cũ | external/timeout | P1 | codex-lease-retry.test |
| 4 | Video `rendering`, `run_url` trỏ run `completed`, nhịp tim 1 phút trước | Về `queued` ngay | state | P1 | daily.test |
| 5 | Video `rendering`, `run_url` rỗng (máy nhà), nhịp tim 1 phút trước | Giữ `rendering` | null/trust | P1 | daily.test |
| 6 | `run_url` trỏ repo KHÁC repo cấu hình | Không gửi `GH_TOKEN` tới đó; coi như không biết trạng thái | trust boundary | P1 | đã có ở confirmedTerminalManualRun — daily.test gọi qua |
| 7 | GitHub API timeout khi tra run | Rơi về ngưỡng im lặng, không requeue bừa | external/timeout | P2 | daily.test |
| 8 | Video lịch sử im lặng 6 giờ, run không rõ | Giữ `rendering` (ngưỡng 7 giờ) | boundary | P2 | daily.test |
| 9 | Hàng đợi: video mới id nhỏ, video dở id lớn, video có `renderRank`=1 | Thứ tự: rank → dở → mới | ordering | P2 | daily.test |
| 10 | Hàng đợi 4 video | Dispatch đúng 3, video thứ 4 giữ `queued` | boundary | P2 | render-dispatch.test |
| 11 | Dispatch trả 403 (thiếu actions:write) | `renderVideo` chạy tại chỗ cho đúng video đó | external/failure | P1 | render-dispatch.test |
| 12 | Studio đang tạm ngưng AI | Không dispatch, trả `false` | state | P2 | render-dispatch.test |
| 13 | Lượt 3, cảnh dựng tăng 300→400 | Không `failed`, attempt về 1 (đếm lượt LIÊN TIẾP không tiến bộ) | boundary | P1 | life-budget.test |
| 14 | Lượt 3, cảnh dựng 300→300 | `giveUp` = true | boundary | P1 | life-budget.test |
| 15 | `LIFE_RENDER_BUDGET_MINUTES` = 'abc' / '' / '-5' | Dùng mặc định 230 | invalid input | P2 | life-budget.test |
| 16 | Hai bản ghi cùng id YouTube: null và 4654 | Thời lượng = 4654 | null/duplicate | P1 | retention-store.test |
| 17 | `retentionCurve` trả mảng rỗng | Không ghi đè bản đã lưu bằng rỗng | empty | P2 | video-insights-snapshot.test |
| 18 | Trang Phân tích, bản đăng chưa có đường cong | Hiện câu 'Chưa có số giữ chân cho bản đăng này.' | empty UI | P2 | retention-curve.test |
| 19 | `progress` null hoặc không có bước `run` | `renderStage` trả null, dải không hiện video đó | null | P2 | render-progress.test |
| 20 | Lượt 2 dựng 250 cảnh, lượt trước 300 (cache `.render` mất) | Tính như không tiến bộ: attempt+1, hết 3 lượt thì `giveUp` | boundary | P2 | life-budget.test |
| 21 | Job A giữ khoá, một lượt vẽ kéo dài 6 phút (> CODEX_LEASE_MS) | Khoá được gia hạn suốt lượt vẽ; job B KHÔNG giành được khoá cho tới khi A lưu token mới và nhả | concurrency/time | P1 | codex-lease.test |
| 22 | Job A làm mới xong và nhả khoá; job B (env nạp từ trước, token cũ) giành khoá trống | B đọc lại DB, thấy token đã mới → dùng bản mới, KHÔNG refresh | concurrency/stale | P1 | codex-lease.test |
| 23 | daily gọi renderQueue 3 lần/lượt, 2 job render đang chạy | Tổng job đang chạy sau lượt ≤ MAX_RENDER_JOBS (3), không phải 9 | boundary | P1 | render-dispatch.test / daily.test |
| 24 | Dựng tại chỗ trong job daily đã chạy 230 phút trước khi claim video | Ngân sách tính từ ĐẦU JOB → dừng ngay, không bị cắt ở phút 355 | time | P1 | life-budget.test |
| 25 | Video từng bị dừng vì ngân sách (renderAttempt=3), sau đó xong / bị QC trả / dựng lại tay | Bộ đếm lượt về 0 khi video vào đường dựng KHÁC lượt-kế-vì-ngân-sách; không failed oan | state | P1 | life-budget.test |
| 26 | Bước 'images' treo 2 giờ nhưng nhịp tim vẫn ghi updatedAt mỗi phút | 'chưa nhích' tính từ log cuối của bước đang chạy → 120 phút, không phải 0 | state | P2 | render-progress.test |
| 27 | Video lịch sử bước 'images' chỉ tick không chữ, tick gần nhất 1 phút trước, log cuối 'Bắt đầu' 3 giờ trước | 'chưa nhích' = 1 phút (mốc mới nhất giữa log cuối và tick cuối), KHÔNG cảnh báo | state | P1 | render-progress.test / progress.test |
| 28 | Dựng tại chỗ trong daily: renderQueue lần 2 gọi renderVideo khi ngân sách tiến trình đã cạn | KHÔNG claim video chuyện đời (để queued), không chạy lại TTS/đạo diễn, không tăng attempt | time/state | P1 | life-budget.test |
| 29 | Lượt 1 không tiến bộ (attempt 2), lượt 2 CÓ tiến bộ, lượt 3 không tiến bộ | Tiến bộ đưa attempt về 1 → lượt 3 thành attempt 2, chưa giveUp (đếm lượt LIÊN TIẾP không tiến bộ) | boundary | P1 | life-budget.test |
| 30 | Giành được khoá Codex, đọc lại auth từ DB thì DB lỗi | KHÔNG dùng token trong env; nhả khoá, ném lỗi rõ ràng (bỏ lượt vẽ) | external/failure | P1 | codex-lease-retry.test |

<!-- P1 = sai là hỏng data/security/tiền · P2 = bug thấy được · P3 = hiếm, ghi nhận không ép test.
     Mỗi case phải viết được thành test NGAY: "items=[] → 200 với total=0" đạt; "cần handle null" KHÔNG đạt. -->

## Verification plan

Mọi case P1/P2 có test ở file ghi trong cột cuối; reviewer đối chiếu diff với bảng. Case 6 đã có test sẵn trong repo cho `confirmedTerminalManualRun`, task 2 chỉ phải gọi qua nó, không tự dựng URL.
