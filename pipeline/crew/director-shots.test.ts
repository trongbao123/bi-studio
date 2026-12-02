import { describe, expect, it } from "vitest";
import { defaultEdl, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { shotAt } from "@/lib/crew/analyst";
import { capOutput } from "../crew";
import { compactDirectorShots, expandDirectorShots, type NarratedSpan } from "./director-shots";

describe("compactDirectorShots", () => {
  it("1300 shot nén lại vẫn dưới 150 KB và không bị capOutput cắt (mặc định 200 KB)", () => {
    const shots = Array.from({ length: 1300 }, (_, i) => ({ start: i * 10, end: i * 10 + 9, kind: i % 2 === 0 ? "art" : "map" }));
    const cues: NarratedSpan[] = shots.map((shot, i) => ({ start: shot.start, end: shot.end, text: `Đoạn lời kể dài cho cảnh số ${i}, đủ chữ để thử kích thước thật của output nén lại.` }));

    const compact = compactDirectorShots(shots, cues);
    const bytes = Buffer.byteLength(JSON.stringify(compact), "utf8");

    expect(bytes).toBeLessThan(150_000);
    expect(capOutput(compact)).toBe(compact); // không bị cắt — capOutput trả nguyên object khi dưới 200 KB mặc định
  });
});

describe("compactDirectorShots ↔ expandDirectorShots (round-trip) → shotAt", () => {
  const shots = [
    { id: "s0000", start: 0, end: 10, kind: "art" as const },
    { id: "s0001", start: 10, end: 20, kind: "map" as const },
  ];
  const cues: NarratedSpan[] = [
    { start: 0, end: 10, text: "Mở đầu câu chuyện." },
    { start: 10, end: 20, text: "Diễn biến chính xảy ra ở đây." },
  ];

  it("nén rồi giãn lại đúng giây/loại cảnh/lời kể, shotAt định vị đúng shot EDL", () => {
    const compact = compactDirectorShots(shots, cues);
    // Giả lập đường đi thật: nén → lưu `crew_jobs.output` (JSON) → đọc lại → parse → giãn.
    const stored: unknown = JSON.parse(JSON.stringify(compact));
    const { shots: expanded, narrationByShotId } = expandDirectorShots(stored as typeof compact);

    expect(expanded).toEqual<DirectorShot[]>([
      { id: "s0000", start: 0, end: 10, kind: "art" },
      { id: "s0001", start: 10, end: 20, kind: "map" },
    ]);
    expect(narrationByShotId.s0000).toBe("Mở đầu câu chuyện.");
    expect(narrationByShotId.s0001).toBe("Diễn biến chính xảy ra ở đây.");

    const edl: Edl = defaultEdl(expanded, "lich-su");
    expect(shotAt(edl, expanded, 15)?.shotId).toBe("s0001");
    expect(shotAt(edl, expanded, 999)).toBeNull();
  });

  it("giây tròn 2 chữ số thập phân", () => {
    const compact = compactDirectorShots([{ start: 1.23456, end: 9.87654 }], []);
    expect(compact.start[0]).toBe(1.23);
    expect(compact.end[0]).toBe(9.88);
  });

  it("coldOpenSeconds đi theo round-trip khi có", () => {
    const compact = compactDirectorShots(shots, cues, 12.5);
    const { coldOpenSeconds } = expandDirectorShots(JSON.parse(JSON.stringify(compact)));
    expect(coldOpenSeconds).toBe(12.5);
  });
});
