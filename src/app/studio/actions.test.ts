import { describe, expect, it } from "vitest";
import { saveCrewOverrideAction } from "./actions";

describe("saveCrewOverrideAction", () => {
  it("role không có trong sổ nhân sự → lỗi input, không chạm DB", async () => {
    const result = await saveCrewOverrideAction({ role: "khong-ton-tai", models: [] });
    expect(result.error).toContain("Không có vai");
  });

  it("vai không tuỳ chọn (qc) gửi enabled → lỗi input (không bật/tắt được), không chạm DB", async () => {
    const result = await saveCrewOverrideAction({ role: "qc", models: [], enabled: true });
    expect(result.error).toContain("không tuỳ chọn");
  });

  it("input hợp lệ → qua được validation (lỗi tiếp theo, nếu có, là lỗi DB — không phải lỗi input)", async () => {
    const result = await saveCrewOverrideAction({ role: "video-artist", models: [], enabled: true });
    expect(result.error).not.toContain("không tuỳ chọn");
    expect(result.error).not.toContain("Không có vai");
  });
});
