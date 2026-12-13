import { describe, expect, it } from "vitest";
import { resolveJobChain } from "@/lib/ai/job-routing";
import { loadCrewOverrides, normalizeCrewOverrides, primaryTextJob, pruneOverrideToChanges, roleEnabled, roleJobChain, setCrewOverridesCache, type CrewOverrides } from "./overrides";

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
  it("bỏ khoá models cũ (chuỗi AI nay nằm ở ai_job_routes), giữ enabled/limit", () => {
    const normalized = normalizeCrewOverrides({
      "film-editor": { models: [{ provider: "gemini", model: "x" }] },
      "video-artist": { models: [{ provider: "gemini", model: "x" }], enabled: true, limit: 2 },
    });
    expect(normalized).toEqual({ "video-artist": { enabled: true, limit: 2 } });
  });
});

describe("primaryTextJob / roleJobChain", () => {
  it("vai có việc văn bản → job đầu tiên kind text; vai chỉ local hoặc không AI → null", () => {
    expect(primaryTextJob("writer")).toBe("writer");
    expect(primaryTextJob("film-editor")).toBe("film-editor");
    expect(primaryTextJob("qc")).toBeNull();
    expect(primaryTextJob("character")).toBeNull();
  });

  it("chuỗi của vai = chuỗi resolver của job chính (web == backend)", () => {
    const overrides = { "film-editor": [{ provider: "codex-cli" as const, model: "" }] };
    expect(roleJobChain("film-editor", overrides)).toEqual(resolveJobChain("film-editor", overrides));
    expect(roleJobChain("qc", {})).toBeNull();
  });
});

describe("pruneOverrideToChanges", () => {
  it("vai tuỳ chọn, enabled true → giữ (cần ghi đè để bật)", () => {
    expect(pruneOverrideToChanges("video-artist", { enabled: true }).enabled).toBe(true);
  });

  it("vai tuỳ chọn, enabled false (đúng mặc định tắt) → bỏ", () => {
    expect(pruneOverrideToChanges("video-artist", { enabled: false }).enabled).toBeUndefined();
  });

  it("vai bắt buộc (không optional), có gửi enabled → vẫn bỏ (không áp dụng cho vai bắt buộc)", () => {
    expect(pruneOverrideToChanges("qc", { enabled: true }).enabled).toBeUndefined();
  });
});

describe("setCrewOverridesCache", () => {
  it("cập nhật cache ngay — loadCrewOverrides(false) kế tiếp thấy giá trị mới, không đợi DB", async () => {
    await loadCrewOverrides(true);
    const next: CrewOverrides = { qc: { enabled: true } };
    setCrewOverridesCache(next);
    expect(await loadCrewOverrides(false)).toEqual(next);
  });
});
