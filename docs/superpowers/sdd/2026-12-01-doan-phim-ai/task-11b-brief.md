### Task 11b: Vòng sửa cho kênh chuyện đời (tách từ Task 11 — spec G7)

**Files:**
- Create: `pipeline/life-revision.ts`, `pipeline/life-revision.test.ts`
- Modify: `pipeline/render.ts` (buildVideo / buildOnKaggle ~613-760, renderVideo bước cất), `pipeline/compile.ts` (qcGate ~113)
- Create (nếu cần dùng chung): `pipeline/crew/qc-outcome.ts` — tách từ lịch sử: `qcSummaryText`, ánh xạ quyết định → trạng thái + Telegram, để 2 kênh dùng chung (lịch sử chuyển sang import từ đây, không đổi hành vi)

**Interfaces:**
- Consumes: `runQcAndRevise` (pipeline/crew/revision.ts — đọc chữ ký thật), `scoreVideo/decide/MAX_REVISION_ROUNDS` (src/lib/crew/qc-score.ts), `machineQc` (pipeline/qc-machine.ts), `reviewVideoWindow/qcWindows` + `makeProxy`, `patchEdl` (pipeline/crew/film-editor.ts), EDL chuyện đời (edl<tag>.json, `planLongShots` với edl), CrewRecorder.
- Produces: `makeLifeRerender(ctx): (shotIds: string[], edl: Edl, round: number) => Promise<string>` — ánh xạ shotId (= ảnh/scene) → nhóm crossfade như `planLongShots`/`crossfadeGroup`; dựng lại CHỈ các nhóm chứa shot đổi bằng đường ffmpeg CPU (có đốt phụ đề như đường CPU hiện có), kiểm codec/pix_fmt/fps/timebase bằng ffprobe so với bản Kaggle (lệch → encode lại nhóm cho khớp), ghép lại tại ranh giới nhóm bằng concat `-c copy` (ranh giới không trùng keyframe → encode lại đoạn giáp ranh), trộn lại tiếng đã trộn sẵn; MỖI VÒNG GHI FILE RIÊNG (long.r<N>.mp4) và xoá file trung gian/vòng thua như lịch sử.

**Yêu cầu (bám spec §8.2–8.4, quy ước lịch sử đã duyệt ở Task 11):**
- Chuyện đời không có cold open (offset 0). Không thêm kernel Kaggle cho vòng sửa (CPU tại chỗ).
- Quyết định cuối lấy từ bản được giữ; giữ bản tốt nhất (ưu tiên machinePass); bất kỳ lỗi nào trong vòng sửa → giữ bản tốt nhất/vòng 0, không mất video.
- Tới khi Task 12: publish → đường ready/tự đăng hiện có; approval/held/reject → status failed + error "QC: <quyết định> — điểm X — <lỗi chính>" + Telegram (held/reject/QC AI bị bỏ qua) — dùng chung helper với lịch sử.
- compile.ts qcGate cũ thay bằng machineQc + (nếu video dài) vòng QC; giữ hành vi cũ cho video không đi đường mới.
- ⏱ log; crew jobs qc / film-editor attempt n.

- [ ] Test `life-revision.test.ts`: ánh xạ shot→nhóm đúng; chỉ nhóm chứa shot đổi được dựng lại (đếm lời gọi encode); tổng thời lượng giữ nguyên (ffmpeg thật, 3 nhóm nhỏ); file mỗi vòng khác nhau; codec lệch → encode lại.
- [ ] Test tích hợp renderVideo/compile với fakes: decision publish/approval/held ánh xạ đúng trạng thái.
- [ ] Chạy test liên quan + test lịch sử (không đổi hành vi), tsc, lint, clean-scan; commit.
