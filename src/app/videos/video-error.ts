/**
 * Phân loại lỗi video thành 1 dòng tiếng Việt ngắn + cách sửa — để chủ kênh không phải đọc nguyên văn
 * lỗi kỹ thuật tiếng Anh. Bảng mẫu khớp theo thứ tự khai báo (mẫu cụ thể hơn nên đứng trước); chưa khớp
 * mẫu nào → "Lỗi khác".
 */
export type ErrorClass = { id: string; label: string; fix: string };

type ErrorRule = ErrorClass & { match: RegExp };

const UNKNOWN: ErrorClass = { id: "unknown", label: "Lỗi khác", fix: "Mở video để xem chi tiết lỗi gốc" };

const RULES: ErrorRule[] = [
  {
    id: "codex-token",
    label: "Codex hết phiên đăng nhập",
    fix: "Đăng nhập lại Codex và cập nhật secret CODEX_AUTH_JSON",
    match: /refresh token was already used|invalid_grant|token\s*(đã\s*)?(hết hạn|expired)/i,
  },
  {
    id: "moderation",
    label: "Ảnh bị chặn kiểm duyệt",
    fix: "Đổi mô tả cảnh rồi dựng lại",
    match: /moderation_blocked|safety_violations/i,
  },
  {
    id: "quota",
    label: "Hết hạn mức AI",
    fix: "Đợi quota reset hoặc đổi model trong Cài đặt",
    match: /quotaExceeded|rate.?limit|resource_exhausted|429/i,
  },
  {
    id: "youtube-auth",
    label: "Kết nối YouTube lỗi",
    fix: "Kết nối lại kênh YouTube",
    match: /upload youtube lỗi|google oauth lỗi|insufficientpermissions/i,
  },
  {
    id: "tts",
    label: "Lỗi tạo giọng đọc (TTS)",
    fix: "Dựng lại — nếu lặp lại, thử đổi giọng đọc",
    match: /tts lỗi|ivoi job lỗi|nạp model lỗi|vieneu/i,
  },
  {
    id: "ffmpeg",
    label: "Lỗi ghép video (ffmpeg)",
    fix: "Dựng lại video",
    match: /ffmpeg lỗi/i,
  },
  {
    id: "kaggle",
    label: "Lỗi hạ tầng Kaggle/GPU",
    fix: "Kiểm tra GPU/Kaggle rồi dựng lại",
    match: /kaggle lỗi|đẩy kernel lỗi|tạo dataset lỗi|push kernel lỗi/i,
  },
  {
    id: "image",
    label: "Lỗi vẽ ảnh cảnh",
    fix: "Dựng lại — nếu lặp lại, thử đổi nguồn vẽ ảnh trong Cài đặt",
    match: /vẽ ảnh lỗi/i,
  },
];

/** Phân loại 1 chuỗi lỗi thô (tiếng Anh/kỹ thuật) thành nhãn + cách sửa tiếng Việt ngắn gọn. */
export function classifyVideoError(message: string): ErrorClass {
  const rule = RULES.find((r) => r.match.test(message));
  return rule ? { id: rule.id, label: rule.label, fix: rule.fix } : UNKNOWN;
}

/** Một dòng lý do gọn cho danh sách — nhãn phân loại, không phải chuỗi lỗi gốc (xem đủ ở trang chi tiết). */
export function shortReason(message: string): string {
  return classifyVideoError(message).label;
}

export type ErrorGroup = ErrorClass & { count: number };

/** Gom các lỗi cùng nguyên nhân để hiện banner "N video lỗi vì …" — sắp theo số lượng giảm dần. */
export function groupVideoErrors(messages: string[]): ErrorGroup[] {
  const counts = new Map<string, ErrorGroup>();
  for (const message of messages) {
    const cls = classifyVideoError(message);
    const prior = counts.get(cls.id);
    counts.set(cls.id, prior ? { ...prior, count: prior.count + 1 } : { ...cls, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}
