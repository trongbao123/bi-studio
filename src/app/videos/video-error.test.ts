import { describe, expect, it } from "vitest";
import { classifyVideoError, groupVideoErrors, shortReason } from "./video-error";

describe("classifyVideoError", () => {
  it("nhận ra Codex hết phiên đăng nhập từ lỗi refresh token (kèm tên 'kind' thật trong chuỗi)", () => {
    const cls = classifyVideoError('codex (gói) lỗi: 400 {"error":"refresh token was already used too recently"}');
    expect(cls.id).toBe("ai-auth");
    expect(cls.label).toBe("Codex hết phiên đăng nhập");
    expect(cls.fix).toContain("CODEX_AUTH_JSON");
  });

  it("đăng nhập hết hạn của Gemini KHÔNG bị gán nhầm thành Codex — đọc đúng 'kind' trong chuỗi lỗi", () => {
    const cls = classifyVideoError('gemini (gói) đăng nhập hết hạn — chạy lại "node scripts/ai-login.mjs gemini" rồi dán vào Cài đặt AI. (invalid_grant: token revoked)');
    expect(cls.id).toBe("ai-auth");
    expect(cls.label).toBe("Gemini hết phiên đăng nhập");
    expect(cls.fix).not.toContain("Codex");
    expect(cls.fix).toContain("GEMINI_OAUTH_CREDS");
  });

  it("CLAUDE-ACC-FALLBACK: gói bị tắt quyền có nhãn riêng, không rơi về Lỗi khác", () => {
    const cls = classifyVideoError("claude (gói) lỗi: Your organization has disabled Claude subscription access for Claude Code");
    expect(cls.id).toBe("ai-access");
    expect(cls.label).toContain("Claude");
  });

  it("hết hạn mức của CLI AI ghi rõ tên gói, không lẫn quota YouTube", () => {
    const cls = classifyVideoError("claude (gói) hết lượt: usage limit reached");
    expect(cls.id).toBe("ai-quota");
    expect(cls.label).toBe("Hết hạn mức AI (Claude)");
  });

  it("quotaExceeded của YouTube API KHÔNG bị gán là hết hạn mức AI", () => {
    const cls = classifyVideoError("Upload YouTube lỗi: 403 quotaExceeded");
    expect(cls.id).toBe("youtube-quota");
    expect(cls.label).toBe("Hết hạn mức YouTube API");
    expect(cls.fix).not.toMatch(/AI/);
  });

  it("'429' lẫn trong số khác (dataset 54291) không bị coi là lỗi quota — vẫn nhận đúng là lỗi Kaggle", () => {
    const cls = classifyVideoError("đẩy kernel lỗi: dataset 54291 không hợp lệ");
    expect(cls.id).toBe("kaggle");
  });

  it("thông điệp quota YouTube THẬT (pipeline/youtube.ts: 'exceeded your <a>quota</a>') vẫn nhận đúng, không rơi về youtube-auth", () => {
    const cls = classifyVideoError('Upload YouTube lỗi: 403 The request cannot be completed because you have exceeded your <a href="https://support.google.com/youtube/answer/71673">quota</a>.');
    expect(cls.id).toBe("youtube-quota");
  });

  it("thông điệp hết số video được upload trong ngày cũng là youtube-quota", () => {
    const cls = classifyVideoError("Upload YouTube lỗi: 403 The user has exceeded the number of videos they may upload.");
    expect(cls.id).toBe("youtube-quota");
  });

  it("hết hạn mức vẽ ảnh (Gemini 429) giữ nhãn hạn mức, không rơi về 'Lỗi vẽ ảnh cảnh' chung chung", () => {
    const cls = classifyVideoError("Gemini vẽ ảnh lỗi: 429 quotaExceeded");
    expect(cls.id).toBe("image-quota");
    expect(cls.label).toBe("Hết hạn mức vẽ ảnh");
  });

  it("lỗi vẽ ảnh KHÔNG phải quota vẫn là 'Lỗi vẽ ảnh cảnh' chung chung", () => {
    const cls = classifyVideoError("Gemini vẽ ảnh lỗi: nội dung bị từ chối");
    expect(cls.id).toBe("image");
  });

  it("YoutubeAuthError 'Token YouTube đã hết hạn…' được nhận đúng là lỗi kết nối YouTube, không rơi vào Lỗi khác", () => {
    const cls = classifyVideoError("Token YouTube đã hết hạn hoặc bị thu hồi — bấm “Kết nối YouTube” lại.");
    expect(cls.id).toBe("youtube-auth");
  });

  it("Kaggle đứng trước TTS: tên kernel chứa 'vieneu' vẫn được nhận là lỗi Kaggle", () => {
    const cls = classifyVideoError("đẩy kernel lỗi: không tạo được kernel bi-vieneu-tts");
    expect(cls.id).toBe("kaggle");
  });

  it("nhận ra ảnh bị chặn kiểm duyệt", () => {
    expect(classifyVideoError('... safety_violations=[self-harm, violence]. "code": "moderation_blocked"').id).toBe("moderation");
  });

  it("nhận ra lỗi ffmpeg", () => {
    expect(classifyVideoError("ffmpeg lỗi: Invalid data found when processing input").id).toBe("ffmpeg");
  });

  it("nhận ra lỗi TTS khi không phải Kaggle", () => {
    expect(classifyVideoError("ivoi job lỗi: timeout đọc giọng").id).toBe("tts");
  });

  it("chưa khớp mẫu nào thì là Lỗi khác, không bịa nguyên nhân", () => {
    const cls = classifyVideoError("một lỗi lạ chưa từng thấy 0xDEADBEEF");
    expect(cls.id).toBe("unknown");
    expect(cls.label).toBe("Lỗi khác");
  });

  it("shortReason trả đúng nhãn ngắn dùng cho 1 dòng danh sách", () => {
    expect(shortReason("ffmpeg lỗi: core dumped")).toBe("Lỗi ghép video (ffmpeg)");
  });
});

describe("groupVideoErrors", () => {
  it("gom theo nguyên nhân và sắp theo số lượng giảm dần", () => {
    const groups = groupVideoErrors([
      'codex (gói) lỗi: refresh token was already used too recently',
      'codex (gói) lỗi: refresh token was already used too recently',
      "ffmpeg lỗi: core dumped",
      'codex (gói) lỗi: refresh token was already used too recently',
    ]);
    expect(groups).toEqual([
      { id: "ai-auth", label: "Codex hết phiên đăng nhập", fix: "Đăng nhập lại Codex và cập nhật secret CODEX_AUTH_JSON (acc Pro, vẽ ảnh) hoặc CODEX_TEXT_AUTH_JSON (acc Plus, việc chữ)", count: 3 },
      { id: "ffmpeg", label: "Lỗi ghép video (ffmpeg)", fix: "Dựng lại video", count: 1 },
    ]);
  });

  it("danh sách rỗng trả mảng rỗng", () => {
    expect(groupVideoErrors([])).toEqual([]);
  });
});

describe("lỗi 'QC: approval/held' (video chờ chủ kênh xem, không phải hỏng)", () => {
  it("gán nhãn 'QC chờ bạn xem' thay vì Lỗi khác", () => {
    for (const message of ["QC: approval — AI chưa chấm đủ cửa sổ", "QC: held — điểm 80 < 90"]) {
      const cls = classifyVideoError(message);
      expect(cls.id).toBe("qc-review");
      expect(cls.label).toBe("QC chờ bạn xem");
    }
  });

  it("chỉ khớp khi 'QC:' đứng đầu chuỗi", () => {
    expect(classifyVideoError("ffmpeg lỗi trong bước QC: approval").id).toBe("ffmpeg");
  });
});
