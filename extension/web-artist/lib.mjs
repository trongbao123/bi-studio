/** Cạnh ngắn nhất (px) để một ảnh trong trang được coi là ảnh vẽ, loại avatar/biểu tượng. */
export const MIN_ARTWORK_SIDE = 256;

/** Ngưỡng tỉ lệ để gọi là ngang / dọc. */
const WIDE_RATIO = 1.15;
const TALL_RATIO = 0.87;

/** Mẫu câu báo hết hạn mức tạo ảnh (tiếng Anh + tiếng Việt). */
const LIMIT_PATTERNS = [
  /reached (?:the |your )?(?:image )?(?:generation )?(?:limit|cap)/i,
  /hit (?:the |your )?(?:image )?(?:generation )?limit/i,
  /(?:image generation|image creation) limit/i,
  /(?:can'?t|cannot|unable to) (?:create|generate) (?:more )?images? (?:right now|until|for)/i,
  /try again (?:in|after|later|tomorrow)/i,
  /(?:đạt|hết|chạm) (?:giới hạn|hạn mức)/i,
  /(?:giới hạn|hạn mức) (?:tạo|vẽ) ảnh/i,
  /thử lại (?:sau|vào|lúc)/i,
];

/** Mẫu câu từ chối / không vẽ được. */
const REFUSAL_PATTERNS = [
  /(?:can'?t|cannot|unable to) (?:create|generate|make) (?:that|this|the) image/i,
  /content policy|violates? (?:our|the) (?:content )?policies/i,
  /không thể (?:tạo|vẽ)/i,
  /vi phạm chính sách/i,
];

/**
 * Nhãn khung hình theo kích thước.
 * @param width - rộng px
 * @param height - cao px
 * @returns "ngang 16:9" | "dọc 9:16" | "vuông 1:1"
 */
export function aspectLabel(width, height) {
  const ratio = width / height;
  if (ratio >= WIDE_RATIO) {
    return "ngang 16:9";
  }

  if (ratio <= TALL_RATIO) {
    return "dọc 9:16";
  }

  return "vuông 1:1";
}

/**
 * Dựng câu lệnh dán vào ChatGPT: prompt của Studio + yêu cầu khung hình, một ảnh, không chữ.
 * @param job - mục nhận từ /next (prompt, width, height)
 * @returns chuỗi dán vào ô chat
 */
export function buildDrawPrompt(job) {
  const frame = aspectLabel(job.width, job.height);
  const lines = [
    String(job.prompt).trim(),
    "",
    `Yêu cầu: vẽ đúng 1 ảnh, khung ${frame} (${job.width}x${job.height}), không chữ, không logo, không chú thích. Vẽ ngay, đừng hỏi lại.`,
  ];

  return lines.join("\n");
}

/**
 * Chọn ảnh lớn nhất (theo diện tích gốc) trong danh sách ứng viên của lượt trả lời mới nhất.
 * @param candidates - [{ src, width, height }]
 * @returns ứng viên lớn nhất đủ cạnh tối thiểu, hoặc null
 */
export function pickLargestImage(candidates) {
  let best = null;
  for (const candidate of candidates ?? []) {
    const shortSide = Math.min(candidate.width, candidate.height);
    if (!candidate.src || shortSide < MIN_ARTWORK_SIDE) {
      continue;
    }

    const area = candidate.width * candidate.height;
    if (!best || area > best.width * best.height) {
      best = candidate;
    }
  }

  return best;
}

/**
 * Phân loại chữ trong lượt trả lời khi chưa có ảnh.
 * @param text - nội dung lượt trả lời
 * @returns "limit" (hết hạn mức) | "failed" (từ chối/không vẽ được) | null (chưa rõ)
 */
export function classifyReplyText(text) {
  const content = String(text ?? "");
  if (LIMIT_PATTERNS.some((pattern) => pattern.test(content))) {
    return "limit";
  }

  if (REFUSAL_PATTERNS.some((pattern) => pattern.test(content))) {
    return "failed";
  }

  return null;
}

/**
 * Cắt thông điệp lỗi theo trần của /event.
 * @param message - thông điệp
 * @param max - trần ký tự
 * @returns chuỗi đã cắt
 */
export function clampMessage(message, max = 500) {
  return String(message ?? "").slice(0, max);
}

/**
 * Tiến độ hiển thị trên huy hiệu.
 * @param done - đã xong
 * @param total - tổng
 * @returns "x/N" hoặc rỗng khi chưa biết
 */
export function progressLabel(done, total) {
  if (!Number.isFinite(total) || total <= 0) {
    return "";
  }

  return `${done}/${total}`;
}
