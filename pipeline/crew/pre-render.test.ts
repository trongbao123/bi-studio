import { describe, expect, it, vi } from "vitest";
import { defaultEdl, type DirectorShot } from "@/lib/crew/edl";
import { applyColoristGrades } from "./colorist";
import { retentionIssues } from "./retention-editor";
import { runVideoArtist } from "./video-artist";

const shots: DirectorShot[] = [
  { id: "first", start: 0, end: 6, kind: "art" },
  { id: "second", start: 6, end: 12, kind: "art" },
];

describe("vai tiền kỳ dựng", () => {
  it("Colorist chỉ đổi màu được phép cho cảnh đã gửi mẫu", () => {
    const edl = defaultEdl(shots, "chuyen-doi");
    const result = applyColoristGrades({
      edl,
      channel: "chuyen-doi",
      sampledShotIds: new Set(["first"]),
      suggestions: [
        { shotId: "first", grade: "invented" },
        { shotId: "first", grade: "night" },
        { shotId: "second", grade: "night" },
      ],
    });
    expect(result.shots[0]).toEqual({ ...edl.shots[0], grade: "night" });
    expect(result.shots[1]).toBe(edl.shots[1]);
  });

  it("Retention chỉ đưa rủi ro hợp lệ vào đúng shot và mốc", () => {
    expect(retentionIssues({
      shots,
      risks: [{ shotId: "unknown", reason: "lạc mốc" }, { shotId: "second", reason: "đứng hình quá lâu" }],
    })).toEqual([expect.objectContaining({ at: 6, until: 12, shotIds: ["second"], criterion: "pacing" })]);
  });

  it("Video Artist không gọi Kaggle khi trần bằng 0", async () => {
    const edl = defaultEdl(shots, "lich-su");
    edl.shots[0].emphasis = ["hero_clip"];
    const render = vi.fn();
    const clips = await runVideoArtist({
      edl, limit: 0, frames: [{ shotId: "first", jpg: "first.jpg" }], videoId: 1, dir: "/unused",
    }, render);
    expect(clips.size).toBe(0);
    expect(render).not.toHaveBeenCalled();
  });
});
