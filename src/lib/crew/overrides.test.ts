import { describe, expect, it } from "vitest";
import { crewRoutes, loadCrewOverrides, normalizeCrewOverrides, primaryRouteLabel, pruneOverrideToChanges, roleEnabled, setCrewOverridesCache, type CrewOverrides } from "./overrides";
import { roleById } from "./roster";

describe("crewRoutes", () => {
  it("không ghi đè → trả chuỗi mặc định của sổ nhân sự", () => {
    expect(crewRoutes("film-editor", {})).toEqual(roleById("film-editor").models);
  });

  it("ghi đè models thắng mặc định", () => {
    const overrides: CrewOverrides = { "film-editor": { models: [{ provider: "gemini", model: "" }] } };
    expect(crewRoutes("film-editor", overrides)).toEqual([{ provider: "gemini-cli", model: "" }]);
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

describe("primaryRouteLabel", () => {
  it("vai không có chuỗi AI văn bản (models rỗng) → nhãn code/kho", () => {
    expect(primaryRouteLabel("character", {})).toBe("code/kho");
  });

  it("vai có chuỗi AI mặc định → nhãn tên hãng + model mặc định của sổ nhân sự", () => {
    const [first] = roleById("writer").models;
    expect(primaryRouteLabel("writer", {})).toBe(first.model ? `Claude (gói Pro) · ${first.model}` : "Claude (gói Pro)");
  });

  it("có ghi đè models và model cụ thể → nhãn kèm tên model", () => {
    const overrides: CrewOverrides = { writer: { models: [{ provider: "gemini", model: "gemini-3.8-flash" }] } };
    expect(primaryRouteLabel("writer", overrides)).toBe("Gemini (gói Google) · gemini-3.8-flash");
  });
});

describe("pruneOverrideToChanges", () => {
  it("models giống mặc định sổ nhân sự → bỏ (không ghi đè dù gửi lên)", () => {
    const defaults = roleById("writer").models;
    expect(pruneOverrideToChanges("writer", { models: defaults }).models).toBeUndefined();
  });

  it("models khác mặc định → giữ", () => {
    const changed = [{ provider: "gemini" as const, model: "" }];
    expect(pruneOverrideToChanges("writer", { models: changed }).models).toEqual(changed);
  });

  it("vai tuỳ chọn, enabled true → giữ (cần ghi đè để bật)", () => {
    expect(pruneOverrideToChanges("video-artist", { models: [], enabled: true }).enabled).toBe(true);
  });

  it("vai tuỳ chọn, enabled false (đúng mặc định tắt) → bỏ", () => {
    expect(pruneOverrideToChanges("video-artist", { models: [], enabled: false }).enabled).toBeUndefined();
  });

  it("vai bắt buộc (không optional), có gửi enabled → vẫn bỏ (không áp dụng cho vai bắt buộc)", () => {
    expect(pruneOverrideToChanges("qc", { models: roleById("qc").models, enabled: true }).enabled).toBeUndefined();
  });
});

describe("setCrewOverridesCache", () => {
  it("cập nhật cache ngay — loadCrewOverrides(false) kế tiếp thấy giá trị mới, không đợi DB", async () => {
    await loadCrewOverrides(true);
    const next: CrewOverrides = { qc: { models: [{ provider: "gemini", model: "" }] } };
    setCrewOverridesCache(next);
    expect(await loadCrewOverrides(false)).toEqual(next);
  });
});
