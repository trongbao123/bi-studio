// Trần đỉnh mẫu dùng chung ở MỌI bước trộn tiếng CUỐI ra file release (lịch sử, chuyện đời, mở đầu trailer).
// `alimiter` chặn đỉnh theo MẪU (sample peak), không phải đỉnh THỰC giữa 2 mẫu (true peak, inter-sample) mà
// `ebur128=peak=true` đo — đo thật trên video đã đăng: trần mẫu 0,95 (~-0,45 dBFS) vẫn ra đỉnh thật +0,2
// dBTP, vượt ngưỡng rè -1 dBTP của `pipeline/qc-machine.ts` (§8.1) → trượt QC máy. 0,84 (~-1,5 dBFS) chừa đủ
// dư cho nội suy inter-sample; đo lại cùng video qua trần này ra -1,5 dBTP, đạt ngưỡng.
export const TRUE_PEAK_SAFE_LIMIT = 0.84;

/**
 * Trần đỉnh mẫu của tiếng đã trộn xuất release (-2 dBFS): chừa ~1 dB cho AAC overshoot khi mã hoá (AAC là lossy, đỉnh
 * sau giải mã có thể cao hơn đỉnh mẫu trước mã hoá) — #10013 đo +2,48 dBTP ở 1 cửa sổ 10 ms đầu video dù chuỗi lọc đã limit 0,84.
 */
export const EXPORT_PEAK_LIMIT = 0.79;
/** Tần số mẫu cố định TRƯỚC limiter: loudnorm xuất 192 kHz → AAC hạ 96 kHz sau limiter làm sinh đỉnh giữa mẫu mới. */
export const EXPORT_SAMPLE_RATE = 48_000;
/** Mờ vào ở đầu luồng: chặn tiếng bật/đỉnh khởi đầu của loudnorm + limiter (look-ahead chưa đầy). */
export const STARTUP_FADE_SECONDS = 0.25;

/** Đoạn cuối chuỗi tiếng xuất release: hạ về 48 kHz → chặn đỉnh → mờ vào đầu. Dùng ở bước trộn cuối và `remaster:`. */
export function exportPeakGuard(): string {
  return `aresample=${EXPORT_SAMPLE_RATE},alimiter=limit=${EXPORT_PEAK_LIMIT}:level=false,afade=t=in:d=${STARTUP_FADE_SECONDS}`;
}

/**
 * Phiên bản chuỗi tiếng xuất (loudnorm + chặn đỉnh + 48 kHz + mờ vào). TĂNG khi đổi chuỗi này — tên file `-mix` và khoá cache bản
 * cuối chứa số này nên lượt dựng tiếp từ `.render` cũ không giữ tiếng chưa chuẩn hoá.
 */
export const AUDIO_CHAIN_VERSION = 2;
