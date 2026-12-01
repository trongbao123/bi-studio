import { describe, expect, it } from "vitest";
import { crewRoutes, roleEnabled, type CrewOverrides } from "./overrides";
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
});
