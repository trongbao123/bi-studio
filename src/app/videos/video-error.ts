/**
 * Phân loại lỗi video thành 1 dòng tiếng Việt ngắn + cách sửa — để chủ kênh không phải đọc nguyên văn
 * lỗi kỹ thuật tiếng Anh. Phân theo NGUỒN trước (AI CLI/YouTube/Kaggle/TTS/ảnh — tránh gán nhầm nguyên
 * nhân của nguồn này cho nguồn khác, vd quota YouTube ≠ quota AI), rồi theo nội dung lỗi trong nguồn đó.
 * Chưa khớp nguồn/mẫu nào → "Lỗi khác", không suy đoán.
 */
import { ACCESS_DISABLED } from "@/lib/ai/constants/cli-access.constant";
import { failureBeforeHold, isMetadataHoldError, METADATA_HOLD_GUIDE } from "@/lib/story/metadata-hold";
import { QC_REVIEW_ERROR } from "@/lib/video-review";

export type ErrorClass = { id: string; label: string; fix: string };

/** Mã lỗi của video chờ chủ kênh xem vì QC. */
export const QC_REVIEW_CLASS = "qc-review";

/** Mã lỗi của video giữ vì metadata chưa đạt. */
export const METADATA_HOLD_CLASS = "metadata-hold";

/** Mã lỗi chưa phân loại được. */
export const UNKNOWN_CLASS = "unknown";

const UNKNOWN: ErrorClass = { id: UNKNOWN_CLASS, label: "Lỗi khác", fix: "Mở video để xem chi tiết lỗi gốc" };

/** Secret lưu phiên đăng nhập của từng CLI AI (xem src/lib/ai/routing.ts `env` theo `cli`). */
const AI_LOGIN_SECRET: Record<string, string> = { codex: "CODEX_AUTH_JSON (acc Pro, vẽ ảnh) hoặc CODEX_TEXT_AUTH_JSON (acc Plus, việc chữ)", gemini: "GEMINI_OAUTH_CREDS", claude: "CLAUDE_CODE_OAUTH_TOKEN" };

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Cách sửa phiên đăng nhập hết hạn của 1 CLI AI cụ thể — ưu tiên tên secret nếu biết, không gộp chung các nguồn. */
function aiLoginFix(kind: string): string {
  const secret = AI_LOGIN_SECRET[kind];
  return secret ? `Đăng nhập lại ${capitalize(kind)} và cập nhật secret ${secret}` : `Đăng nhập lại ${capitalize(kind)}: chạy "node scripts/ai-login.mjs ${kind}" rồi dán vào Cài đặt AI`;
}

/**
 * Khớp ĐÚNG định dạng lỗi do wrapper CLI AI sinh ra (xem src/lib/ai/cli.ts `classify`):
 * "<kind> (gói) hết lượt: …" / "<kind> (gói) đăng nhập hết hạn …" / "<kind> (gói) lỗi: …" — `kind` là
 * TÊN NGUỒN THẬT (codex/gemini/claude…) lấy từ chính chuỗi lỗi, không suy đoán theo nội dung bên trong.
 */
const AI_WRAPPER = /^([a-z][\w.-]*) \(gói\) (hết lượt|đăng nhập hết hạn|lỗi)\b/i;
/** Token OAuth bị thay trước khi dùng xong (đua giữa các cảnh vẽ song song) — vẫn là lỗi đăng nhập của ĐÚNG `kind` đã khớp ở trên. */
const TOKEN_RACE = /refresh token was already used/i;

const CONTENT_RULES: { id: string; label: string; fix: string; match: RegExp }[] = [
  // Pipeline dừng video chờ chủ kênh xem bằng lỗi "QC: approval…/held…" — không phải hỏng, nên neo đầu chuỗi và đứng đầu bảng.
  { id: QC_REVIEW_CLASS, label: "QC chờ bạn xem", fix: "Mở video, xem bản xuất rồi Duyệt đăng hoặc Trả về", match: QC_REVIEW_ERROR },
  // Kaggle đứng TRƯỚC TTS: tên kernel Kaggle có thể chứa "vieneu" (vd "bi-vieneu-tts") dù lỗi thật là hạ tầng Kaggle.
  { id: "kaggle", label: "Lỗi hạ tầng Kaggle/GPU", fix: "Kiểm tra GPU/Kaggle rồi dựng lại", match: /kaggle lỗi|đẩy kernel lỗi|tạo dataset lỗi|push kernel lỗi/i },
  // quotaExceeded của YouTube Data/Analytics API — KHÔNG phải hạn mức AI (yêu cầu nằm cùng cụm "upload/kết nối youtube").
  // Thông điệp THẬT của pipeline/youtube.ts (Upload YouTube lỗi: 403 "...exceeded your <a…>quota</a>" hoặc "...exceeded the
  // number of videos...") không chứa chữ "quotaExceeded" — khớp thêm cụm "exceeded your…quota"/"exceeded the number of videos".
  { id: "youtube-quota", label: "Hết hạn mức YouTube API", fix: "Đợi YouTube reset hạn mức (theo ngày) rồi thử lại", match: /(upload youtube lỗi|kết nối youtube)[\s\S]{0,160}(quotaexceeded|rate.?limit|exceeded your[\s\S]{0,60}quota|exceeded the number of videos)/i },
  { id: "youtube-auth", label: "Kết nối YouTube lỗi", fix: "Kết nối lại kênh YouTube", match: /upload youtube lỗi|google oauth lỗi|insufficientpermissions|token youtube đã hết hạn|bị thu hồi/i },
  { id: "moderation", label: "Ảnh bị chặn kiểm duyệt", fix: "Đổi mô tả cảnh rồi dựng lại", match: /moderation_blocked|safety_violations/i },
  { id: "ffmpeg", label: "Lỗi ghép video (ffmpeg)", fix: "Dựng lại video", match: /ffmpeg lỗi/i },
  // Hết hạn mức vẽ ảnh đứng TRƯỚC "image" (lỗi vẽ ảnh chung) — giữ đúng thông tin "hết hạn mức", không rơi về nhãn chung chung.
  { id: "image-quota", label: "Hết hạn mức vẽ ảnh", fix: "Đợi quota reset hoặc đổi nguồn vẽ ảnh trong Cài đặt", match: /vẽ ảnh lỗi[\s\S]{0,60}(429|quotaexceeded|resource_exhausted)/i },
  { id: "image", label: "Lỗi vẽ ảnh cảnh", fix: "Dựng lại — nếu lặp lại, thử đổi nguồn vẽ ảnh trong Cài đặt", match: /vẽ ảnh lỗi/i },
  { id: "tts", label: "Lỗi tạo giọng đọc (TTS)", fix: "Dựng lại — nếu lặp lại, thử đổi giọng đọc", match: /tts lỗi|ivoi job lỗi|nạp model lỗi|vieneu/i },
];

/** Video giữ vì metadata chưa đạt; thắng cả lỗi QC đứng cùng vì đây là thứ sẽ lên YouTube. */
const METADATA_HOLD: ErrorClass = { id: METADATA_HOLD_CLASS, label: "Tiêu đề/mô tả/thẻ chưa đạt kiểm định", fix: capitalize(METADATA_HOLD_GUIDE) };

/**
 * @param failure - lỗi thật của lượt sửa
 * @returns nhãn nói lỗi thật trước, metadata sau
 */
function revisionFailed(failure: string): ErrorClass {
  const fix = `${failure}. Metadata cũng chưa đạt: ${METADATA_HOLD_GUIDE}`;

  return { id: "revision-failed", label: "Lượt sửa chưa chạy được", fix };
}

/** Phân loại 1 chuỗi lỗi thô (tiếng Anh/kỹ thuật) thành nhãn + cách sửa tiếng Việt ngắn gọn. */
export function classifyVideoError(message: string): ErrorClass {
  const failure = failureBeforeHold(message);
  if (failure) return revisionFailed(failure);

  if (isMetadataHoldError(message)) return METADATA_HOLD;
  const wrapped = message.match(AI_WRAPPER);
  if (wrapped) {
    const [, kind, category] = wrapped;
    if (category === "hết lượt") return { id: "ai-quota", label: `Hết hạn mức AI (${capitalize(kind)})`, fix: "Đợi quota reset hoặc đổi model trong Cài đặt AI" };
    if (category === "đăng nhập hết hạn" || TOKEN_RACE.test(message)) return { id: "ai-auth", label: `${capitalize(kind)} hết phiên đăng nhập`, fix: aiLoginFix(kind) };

    if (ACCESS_DISABLED.test(message)) {
      const label = `${capitalize(kind)} bị tắt quyền dùng gói`;

      return { id: "ai-access", label, fix: "Đổi tài khoản hoặc đổi nguồn AI trong Cài đặt AI" };
    }

  }
  const rule = CONTENT_RULES.find((r) => r.match.test(message));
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
