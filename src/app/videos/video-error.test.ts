import { describe, expect, it } from "vitest";
import { classifyVideoError, groupVideoErrors, shortReason } from "./video-error";

describe("classifyVideoError", () => {
  it("nhận ra Codex hết phiên đăng nhập từ lỗi refresh token", () => {
    const cls = classifyVideoError('codex (gói) lỗi: 400 {"error":"refresh token was already used too recently"}');
    expect(cls.id).toBe("codex-token");
    expect(cls.label).toBe("Codex hết phiên đăng nhập");
    expect(cls.fix).toContain("CODEX_AUTH_JSON");
  });

  it("nhận ra ảnh bị chặn kiểm duyệt", () => {
    expect(classifyVideoError('... safety_violations=[self-harm, violence]. "code": "moderation_blocked"').id).toBe("moderation");
  });

  it("nhận ra hết hạn mức AI", () => {
    expect(classifyVideoError("Gemini vẽ ảnh lỗi: 429 quotaExceeded").id).toBe("quota");
  });

  it("nhận ra lỗi kết nối YouTube", () => {
    expect(classifyVideoError("Upload YouTube lỗi: 403 insufficientPermissions").id).toBe("youtube-auth");
  });

  it("nhận ra lỗi ffmpeg", () => {
    expect(classifyVideoError("ffmpeg lỗi: Invalid data found when processing input").id).toBe("ffmpeg");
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
      "codex (gói) lỗi: refresh token was already used too recently",
      "codex (gói) lỗi: refresh token was already used too recently",
      "ffmpeg lỗi: core dumped",
      "codex (gói) lỗi: refresh token was already used too recently",
    ]);
    expect(groups).toEqual([
      { id: "codex-token", label: "Codex hết phiên đăng nhập", fix: "Đăng nhập lại Codex và cập nhật secret CODEX_AUTH_JSON", count: 3 },
      { id: "ffmpeg", label: "Lỗi ghép video (ffmpeg)", fix: "Dựng lại video", count: 1 },
    ]);
  });

  it("danh sách rỗng trả mảng rỗng", () => {
    expect(groupVideoErrors([])).toEqual([]);
  });
});
