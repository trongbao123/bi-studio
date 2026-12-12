import { describe, expect, it } from "vitest";
import { CREW_ROLE_IDS, ROSTER, roleById } from "./roster";

describe("ROSTER", () => {
  it("có đúng 29 vai, id duy nhất", () => {
    expect(ROSTER).toHaveLength(29);
    expect(new Set(ROSTER.map((r) => r.id)).size).toBe(29);
    expect(CREW_ROLE_IDS).toHaveLength(29);
  });

  it("mọi vai có đủ các trường không rỗng", () => {
    for (const role of ROSTER) {
      expect(role.responsibilities.length).toBeGreaterThanOrEqual(1);
      expect(role.skills.length).toBeGreaterThanOrEqual(1);
      expect(role.tools.length).toBeGreaterThanOrEqual(1);
      expect(role.permissions.length).toBeGreaterThanOrEqual(1);
      expect(role.title.length).toBeGreaterThan(0);
      expect(role.qualityGate.length).toBeGreaterThan(0);
      expect(role.fallback.length).toBeGreaterThan(0);
    }
  });

  it("video-artist là vai tuỳ chọn, mặc định tắt", () => {
    expect(roleById("video-artist").optional).toBe(true);
  });

  it("film-editor, critic có models[0]", () => {
    expect(roleById("film-editor").models[0]).toBeDefined();
    expect(roleById("critic").models[0]).toBeDefined();
  });

  it("critic và writer dùng AI khác người cho công bằng chấm điểm", () => {
    expect(roleById("critic").models[0].provider).not.toBe(roleById("writer").models[0].provider);
  });

  it("Claude lập dàn ý, Gemini viết chương", () => {
    expect(roleById("story-architect").models[0].provider).toBe("claude-cli");
    expect(roleById("writer").models[0].provider).toBe("gemini-cli");
  });

  it("[AC-4] outline-doctor thuộc phòng phát triển nội dung, chuỗi AI mặc định trùng critic", () => {
    const outlineDoctor = roleById("outline-doctor");
    expect(outlineDoctor.department).toBe("development");
    expect(outlineDoctor.models).toEqual(roleById("critic").models);
  });

  it("critic dùng codex-cli làm AI chính", () => {
    expect(roleById("critic").models[0].provider).toBe("codex-cli");
  });

  it("qc: không có route Gemini/AI văn bản — QC AI chạy bằng engine Kaggle", () => {
    expect(roleById("qc").models).toEqual([]);
  });

  it("video-artist không dùng Grok (tốn credit, chủ kênh cấm)", () => {
    const videoArtist = roleById("video-artist");
    expect(videoArtist.models.some((m) => (m.provider as string) === "grok")).toBe(false);
    expect(videoArtist.tools.some((t) => /grok/i.test(t))).toBe(false);
  });
});
