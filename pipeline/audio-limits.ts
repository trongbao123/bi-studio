// Trần đỉnh mẫu dùng chung ở MỌI bước trộn tiếng CUỐI ra file release (lịch sử, chuyện đời, mở đầu trailer).
// `alimiter` chặn đỉnh theo MẪU (sample peak), không phải đỉnh THỰC giữa 2 mẫu (true peak, inter-sample) mà
// `ebur128=peak=true` đo — đo thật trên video đã đăng: trần mẫu 0,95 (~-0,45 dBFS) vẫn ra đỉnh thật +0,2
// dBTP, vượt ngưỡng rè -1 dBTP của `pipeline/qc-machine.ts` (§8.1) → trượt QC máy. 0,84 (~-1,5 dBFS) chừa đủ
// dư cho nội suy inter-sample; đo lại cùng video qua trần này ra -1,5 dBTP, đạt ngưỡng.
export const TRUE_PEAK_SAFE_LIMIT = 0.84;
