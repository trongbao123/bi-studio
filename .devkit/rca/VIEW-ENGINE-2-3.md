# RCA VIEW-ENGINE-2-3

- failure: fix:fee319d
- investigator: self

## Triệu chứng

Video chuyện đời dùng nhịp v2: đuôi (sau phút 10) thưa tới 176 giây/ảnh (đo 3600 giây, max 224 giây), vượt `LIFE_SCENE_MAX_SECONDS` = 120; video 1500 giây còn 1 ảnh phủ ~900 giây.
Tái hiện: `pnpm exec vitest run src/lib/story/life-director.test.ts` (đỏ trước fix, log `.devkit/red/VIEW-ENGINE-2-F3.log`).

## Root cause

Gốc: src/lib/story/life-director.ts:74
- Vì sao: `lifeImageCap` v2 lấy `round(giây/75)` làm TRẦN ảnh (hiểu "tổng không tăng" thành "bằng số cảnh đạo diễn nhắm"), trong khi ảnh nhịp dày ở 10 phút đầu đã tiêu gần hết phần trần đó.
- Vì sao: vòng gộp ảnh khi vượt trần dồn mọi lần gộp vào đuôi (ảnh nhịp dày được giữ), nên đuôi bị giãn tới gấp ~2,3 lần mà không ai chặn bằng `LIFE_SCENE_MAX_SECONDS`.

## Giả thuyết bị loại

- Nâng hằng `LIFE_MAX_IMAGES` — phép thử: tổng cứng 80 là giới hạn lượt vẽ gpt-image; không đổi, chủ kênh chốt chỉ chấp nhận tăng vài ảnh dưới trần.
- Cắt thêm ảnh ở đuôi sau khi gộp — phép thử: đo 77 cảnh/5760 giây, merge ghép đôi cảnh 75 giây thành 150 giây > 120 nên không thể cắt bù; phải giảm số cảnh đạo diễn nhắm ngay từ đầu (`lifeSceneTarget`).

## Impact

- src/lib/story/life-director.ts: fixed — bỏ `lifeImageCap`, thêm `lifeSceneTarget`.
- pipeline/render.ts: fixed — `planLifeScenes` truyền `LIFE_MAX_IMAGES` làm trần và `lifeSceneTarget` làm số cảnh nhắm.
Sweep: grep -rnE "\b(lifeImageCap|lifeSceneTarget)\b" pipeline src scripts — `lifeImageCap` chỉ có một nơi gọi (`planLifeScenes`, pipeline/render.ts) và đã bỏ; `lifeSceneTarget` chỉ gọi ở `renderVideo` (pipeline/render.ts:1814); video v1 (đang dựng dở) đi nhánh `version === 1` giữ nguyên công thức cũ.

## Cùng lớp lỗi

Pattern: grep -rn "LIFE_MAX_IMAGES" pipeline src --include=*.ts
- pipeline/render.ts:1811: ok — số cảnh nhắm cho nhánh chia đều dự phòng, v1 giữ công thức cũ.
- src/lib/story/life-director.ts:80: fixed — trần cứng của v2 vẫn là `LIFE_MAX_IMAGES`.

## Regression test

Test: src/lib/story/life-director.test.ts
Red: .devkit/red/VIEW-ENGINE-2-F3.log
