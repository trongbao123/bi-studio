# Review Evidence — TU-TIEN-P2

- branch: feat-TU-TIEN-P2
- commit_reviewed: 0318ec7024dddfef7977374dc4b9f10a978d8905
- created_at: 2026-12-13T06:56:08Z
- reviewer: dk-reviewer

- scope: plan re-review vòng 2 (tier large, stage PLAN) — docs/superpowers/plans/2026-12-13-tu-tien-studio-3d-phase2.md @ 0318ec7

## Findings

Vòng 1 (11 major + 6 minor) — kiểm theo bảng "Thay đổi vòng 2":
- [major] #1 chặng/commit/chuyến nối tiếp — Task 2 COMMIT_PROGRESS chung, bỏ cloudStart, test (m)(s)(s2) — status: fixed
- [major] #2 nhân vật khác hệ toạ độ — giữ đường A tới commit, flyTo(B,0), test (p) — status: fixed
- [major] #3 compileAsync sai biến thể RT — PostChain.sceneTarget + PostController.compileAsync bind/khôi phục, test (n); với three r187 khoá program chỉ cần RT ≠ null nên RT nào của composer cũng đúng — status: fixed
- [major] #4 look/veil nhảy ở commit — mixLook + LOOK_BLEND [0,42;0,58] khi camera trong lõi (đã tính: u=0,42 cách tâm lõi ≈2,1 < 0,6R), test (o)(o2) — status: fixed
- [major] #5 cổng fps Tiên cảnh — avg ≥58 + không long task, mốc đo lại sau V2 — status: fixed
- [major] #6 mốc trước V2 — Task 0 merge main trước, DỪNG nếu thiếu — status: fixed
- [major] #7 cấp phát mỗi khung / O(N²) — out + bảng tính sẵn + hạt trên GPU, ngân sách update — status: fixed
- [major] #8 dựng cõi đồng bộ — ngân sách ≤40 ms (l), shared-assets + getRuneAtlas — status: fixed
- [major] #9 đo trên next dev — tu-tien-serve.mjs build+start, làm nóng, longtask — status: fixed
- [major] #10 merge sớm không cổng — Task 5b — status: fixed
- [major] #11 chủ kênh chưa thấy 4 cõi — Task 12b — status: fixed
- [minor] 6 minor vòng 1 (script sớm, texture trong uniforms, actorDetail/markLayer, FallbackPoster, tách Task 1, snapshot trước sửa) — status: fixed

Mới ở bản sửa (không có blocker/major):
- [minor] plan:129,163 (Task 2a/2) — "che kín ở commit" chỉ kiểm uniform độ đục lõi; lõi cầu BackSide bán kính 4 mà còn depthTest/không renderOrder cuối thì vách/đá/nhân vật trong 4 đơn vị quanh exit/entryStation (lùi 12 + nâng 6 có thể nằm trong vách Đáy biển/đảo Thư các) xuyên qua lõi. Builder: lõi depthTest:false, depthWrite:false, fog:false, renderOrder trên cảnh; test kiểm các thuộc tính đó — status: open
- [minor] plan:129 (2a) — chi phí: camera trong khối, 140 puff quad mềm depthTest phủ nhiều lớp toàn màn ở 3840×2160; chỉ có cổng khoảng khung ≤50 ms. Builder: puff mờ sát camera thì thu quad về 0 trong vertex (không raster), đo p95 thời gian khung trong chuyến bay (≤ 20 ms) bằng tu-tien-transition — status: open
- [minor] plan:129 — giữ màu lõi/viền dưới ngưỡng bloom 0,92 (overlay cũ có quy tắc này); veilRim lava [1,0.55,0.2]/bình minh gần ngưỡng — status: open
- [minor] plan:156 — đổi đích trước commit khi u đã ∈ [0,42;0,5) làm look nhảy (C−B)·w, trái (o); và đích mới là trạm khác của CHÍNH cõi B (owned=false, cùng instance) không được dispose B. Thêm hai ca vào (s) — status: open
- [minor] plan:75 — TIEN_CANH_LOOK lấy veil/veilRim "từ world-overlay.ts" mà Task 2 gỡ chế độ mây ở đó: chuyển hằng sang realm-look trước; mixLook với keyLight đối nhau → vector 0 → NaN, cần nhánh dự phòng — status: open
- [minor] plan:110-111 (conformance l/m) — test thời gian trong vitest chạy song song trên Windows dễ chập chờn; chạy nhóm hiệu năng tuần tự (poolOptions singleThread hoặc project riêng) hoặc nới ngưỡng có ghi chú — status: open

## Verdict

verdict: approved
