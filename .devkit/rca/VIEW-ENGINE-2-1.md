# RCA VIEW-ENGINE-2-1

- failure: fix:9d7a895
- investigator: self

## Triệu chứng

Lượt daily khi ngân sách tiến trình chuyện đời đã cạn: `renderVideo` hoãn claim (video giữ `queued`, chưa dựng gì) nhưng `renderQueue` vẫn cộng `run.rendered`, nên log "lượt này: N video render" sai và điều kiện gọi lượt daily kế (`run.rendered + run.written === 0`) coi như lượt có tiến bộ.
Tái hiện: `pnpm exec vitest run pipeline/daily.test.ts` (3 test `renderQueuedVideo` đỏ vì chưa có kết quả phân biệt được hoãn / đã dựng).

## Root cause

Gốc: pipeline/render.ts:1546
- Vì sao: nhánh hoãn claim `shouldDeferLifeClaim` kết thúc bằng `return;` — trả `undefined` giống hệt lúc dựng xong, người gọi không phân biệt được.
- Vì sao: `renderOrDispatch` luôn trả "rendered" sau khi `renderLocally` resolve (render-dispatch.ts:76) và daily.ts:194 cộng `run.rendered` theo chuỗi đó; kết quả hoãn bị mất giữa hai lớp.

## Giả thuyết bị loại

- Đếm sai do `markRenderDispatched`/dispatch — phép thử: ngân sách cạn chỉ xảy ra ở nhánh dựng tại chỗ (dispatch trả "dispatched" trước khi vào `renderVideo`), test `renderQueuedVideo` với dispatch bị chặn cho thấy chỉ nhánh tại chỗ mất kết quả.
- Cần sửa `renderOrDispatch` — loại: file ngoài scope task và hàm này dùng chung; bọc ở `daily.ts` đủ phân biệt mà không đổi chữ ký.

## Impact

- pipeline/daily.ts: fixed — thêm `renderQueuedVideo`, `renderQueue` chỉ cộng `run.rendered` khi "rendered".
- pipeline/render-dispatch.ts: ok — không đổi; `renderOrDispatch` vẫn trả "dispatched" | "rendered", chỉ có daily.ts gọi nó.
- pipeline/life-budget.ts: ok — `shouldDeferLifeClaim` giữ nguyên.
Sweep: grep -rnE "\b(renderVideo|renderOrDispatch)\b" pipeline src scripts (loại test) — nơi gọi `renderVideo` ngoài daily: pipeline/redo-episode.ts:37 (await, bỏ kết quả), pipeline/render.ts:400/2099/2143 (CLI, trả thẳng kết quả cho shell) và history-script (đường lịch sử, không qua nhánh hoãn chuyện đời) — không dùng giá trị trả về nên không đổi hành vi.

## Cùng lớp lỗi

Pattern: grep -rn "rendered++" pipeline src scripts --include=*.ts --include=*.mts
- pipeline/daily.ts:194: fixed — chỉ cộng khi outcome là "rendered".

## Regression test

Test: pipeline/daily.test.ts
Red: .devkit/red/VIEW-ENGINE-2-F1.log
