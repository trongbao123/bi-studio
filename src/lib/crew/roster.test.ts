import { describe, expect, it } from "vitest";
import { AI_JOB_IDS, isAiJobId } from "@/lib/ai/jobs";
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

  it("mọi job trong roster tồn tại trong AI_JOBS, không trùng trong một vai", () => {
    for (const role of ROSTER) {
      for (const job of role.jobs) expect(isAiJobId(job), `${role.id}: ${job}`).toBe(true);
      expect(new Set(role.jobs).size, role.id).toBe(role.jobs.length);
    }
  });

  it("mỗi job trong AI_JOBS thuộc đúng một vai (web điều hướng từ job sang vai được)", () => {
    const owners = new Map<string, string[]>();
    for (const role of ROSTER) for (const job of role.jobs) owners.set(job, [...(owners.get(job) ?? []), role.id]);
    for (const id of AI_JOB_IDS) expect(owners.get(id)?.length, id).toBe(1);
  });

  it("gán job theo việc thật: writer/critic/film-editor/story-architect", () => {
    expect(roleById("writer").jobs).toContain("writer");
    expect(roleById("critic").jobs).toContain("script-critic");
    expect(roleById("script-editor").jobs).toEqual(["script-doctor"]);
    expect(roleById("film-editor").jobs).toEqual(["film-editor", "technical-editor"]);
    expect(roleById("story-architect").jobs).toContain("story-architect");
    expect(roleById("outline-doctor").jobs).toEqual(["outline-doctor"]);
  });

  it("[AC-4] outline-doctor thuộc phòng phát triển nội dung", () => {
    expect(roleById("outline-doctor").department).toBe("development");
  });

  it("voice và qc chỉ có job local (không chuỗi AI văn bản)", () => {
    expect(roleById("voice").jobs).toContain("voice");
    expect(roleById("qc").jobs).toEqual(["video-qc"]);
  });

  it("video-artist không dùng Grok (tốn credit, chủ kênh cấm)", () => {
    const videoArtist = roleById("video-artist");
    expect(videoArtist.jobs).toEqual([]);
    expect(videoArtist.tools.some((t) => /grok/i.test(t))).toBe(false);
  });
});
