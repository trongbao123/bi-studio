import { describe, expect, it } from "vitest";
import { crewRoutes, normalizeCrewOverrides, roleEnabled, type CrewOverrides } from "./overrides";
import { roleById } from "./roster";

describe("crewRoutes", () => {
  it("không ghi đè → trả chuỗi mặc định của sổ nhân sự", () => {
    expect(crewRoutes("film-editor", {})).toEqual(roleById("film-editor").models);
  });

  it("ghi đè models thắng mặc định", () => {
    const overrides: CrewOverrides = { "film-editor": { models: [{ provider: "gemini", model: "" }] } };
    expect(crewRoutes("film-editor", overrides)).toEqual([{ provider: "gemini", model: "" }]);
  });

  it("ghi đè models rỗng → vẫn dùng mặc định", () => {
    const overrides: CrewOverrides = { "film-editor": { models: [] } };
    expect(crewRoutes("film-editor", overrides)).toEqual(roleById("film-editor").models);
  });
});

describe("roleEnabled", () => {
  it("video-artist mặc định tắt", () => {
    expect(roleEnabled("video-artist", {})).toBe(false);
  });

  it("qc mặc định bật (không tuỳ chọn)", () => {
    expect(roleEnabled("qc", {})).toBe(true);
  });

  it("ghi đè enabled:true bật vai tuỳ chọn", () => {
    const overrides: CrewOverrides = { "video-artist": { enabled: true } };
    expect(roleEnabled("video-artist", overrides)).toBe(true);
  });

  it("vai bắt buộc (không optional) không tắt được dù có ghi đè enabled:false", () => {
    const overrides: CrewOverrides = { qc: { enabled: false } };
    expect(roleEnabled("qc", overrides)).toBe(true);
  });
});

describe("normalizeCrewOverrides", () => {
  it("cắt khoảng trắng thừa trong model của route ghi đè", () => {
    const normalized = normalizeCrewOverrides({ "film-editor": { models: [{ provider: "gemini", model: " opus " }] } });
    expect(normalized["film-editor"]?.models).toEqual([{ provider: "gemini", model: "opus" }]);
  });

  it("nhận provider mới thêm vào PROVIDERS (danh sách lấy từ routing.ts, không hard-code riêng)", () => {
    const normalized = normalizeCrewOverrides({ "film-editor": { models: [{ provider: "openrouter", model: "" }] } });
    expect(normalized["film-editor"]?.models).toEqual([{ provider: "openrouter", model: "" }]);
  });
});
