/** Publication starts only after a caller commits this upload reservation state. */
export const YOUTUBE_UPLOAD_RESERVED_STATUS = "uploading" as const;

/** A declined reservation returns the export to the owner for publication. */
export const YOUTUBE_UPLOAD_UNRESERVED_STATUS = "none" as const;

/** The export reached YouTube. */
export const YOUTUBE_UPLOAD_SCHEDULED_STATUS = "scheduled" as const;

/** The upload failed before YouTube accepted a video, so the owner may publish again. */
export const YOUTUBE_UPLOAD_FAILED_STATUS = "failed" as const;

/** Start of `upload_error` when YouTube accepted a video whose id could not be stored. */
export const YOUTUBE_UPLOAD_RECONCILE_PREFIX = "CẦN ĐỐI SOÁT YOUTUBE:";

/** Match pattern of the reconcile marker in SQL `like`. */
export const YOUTUBE_UPLOAD_RECONCILE_PATTERN = `${YOUTUBE_UPLOAD_RECONCILE_PREFIX}%`;

/** Dấu của một lượt upload đang gửi tệp; ngay sau nó là giờ ISO của nhịp mới nhất. */
export const YOUTUBE_UPLOAD_IN_FLIGHT_PREFIX = `${YOUTUBE_UPLOAD_RECONCILE_PREFIX} đang tải lên, nhịp `;

/** Mẫu `like` khớp dấu đang tải. */
export const YOUTUBE_UPLOAD_IN_FLIGHT_PATTERN = `${YOUTUBE_UPLOAD_IN_FLIGHT_PREFIX}%`;

/** Nhịp làm mới dấu khi đang gửi tệp. */
export const YOUTUBE_UPLOAD_HEARTBEAT_MS = 60_000;

/** Nhịp cũ hơn mức này: tiến trình gửi tệp đã chết. */
export const YOUTUBE_UPLOAD_LEASE_MS = 10 * YOUTUBE_UPLOAD_HEARTBEAT_MS;

/** Khoảng chờ trước mỗi lần ghi lại trạng thái đăng khi DB từ chối. */
export const YOUTUBE_UPLOAD_WRITE_RETRY_DELAYS_MS = [500, 1500] as const;

/** Hạn của lượt hỏi phiên upload đã nhận tới đâu. */
export const YOUTUBE_UPLOAD_STATUS_TIMEOUT_MS = 30_000;

/** Khoảng chờ trước mỗi lần hỏi lại phiên còn trả 308; mỗi phần tử là một lần hỏi lại. */
export const YOUTUBE_UPLOAD_SESSION_RECHECK_DELAYS_MS = [2000, 5000, 10_000] as const;

/** Trần của khoảng chờ YouTube yêu cầu qua `Retry-After`. */
export const YOUTUBE_UPLOAD_RETRY_AFTER_LIMIT_MS = 30_000;

/** Đích của lệnh đối soát khi chủ kênh khẳng định YouTube không có video. */
export const YOUTUBE_RECONCILE_ABSENT_ID = "none" as const;

/** Chỗ trống cho id video trong lệnh đối soát khi chưa biết kết cục. */
export const YOUTUBE_RECONCILE_UNKNOWN_ID = "<youtubeId|none>";
