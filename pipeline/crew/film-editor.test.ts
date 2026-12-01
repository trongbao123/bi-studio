import { describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { TextProvider } from "@/lib/ai/types";
import { defaultEdl, shotIdOf, type DirectorShot, type EdlShot } from "@/lib/crew/edl";
import type { QcIssue } from "@/lib/crew/qc-types";
import { editWindows, patchEdl, runFilmEditor } from "./film-editor";

function shot(id: string, start: number, end: number): DirectorShot {
  return { id, start, end };
}

/** AI giả: trả lần lượt các kết quả/`Error` đã định sẵn, theo đúng thứ tự `generateJson` được gọi. */
function fakeProvider(results: Array<unknown | Error>): TextProvider {
  const generateJson = vi.fn();
  for (const r of results) {
    if (r instanceof Error) generateJson.mockRejectedValueOnce(r);
    else generateJson.mockResolvedValueOnce(r);
  }
  return { name: "fake", lastModel: "fake-model", generateText: vi.fn(), generateJson } as unknown as TextProvider;
}

const FINAL_OK = { coldOpen: { shotIds: [], seconds: 0 }, notes: "ok" };

function windowShot(shotId: string): EdlShot {
  return {
    shotId,
    emotion: "calm",
    pace: "normal",
    camera: { move: "hold", zoomFrom: 1.0, zoomTo: 1.0 },
    transitionIn: { type: "cut", seconds: 0.4 },
    grade: "neutral",
    emphasis: [],
  };
}

describe("editWindows", () => {
  const shots: DirectorShot[] = Array.from({ length: 1350 }, (_, i) => shot(shotIdOf(i), i * 4, (i + 1) * 4));

  it("5400s chia thành 9 cửa sổ, mọi shot thuộc đúng 1 cửa sổ, cửa sổ cuối kết thúc = tổng", () => {
    const windows = editWindows(shots, 600, 30);
    expect(windows).toHaveLength(9);
    expect(windows.at(-1)!.to).toBe(5400);
    expect(windows[0].from).toBe(0);

    const allIds = windows.flatMap((w) => w.shotIds);
    expect(allIds).toHaveLength(shots.length);
    expect(new Set(allIds).size).toBe(shots.length);
    expect(allIds).toEqual(shots.map((s) => s.id));

    for (let i = 1; i < windows.length; i++) expect(windows[i].from).toBe(windows[i - 1].to);
  });
});

describe("runFilmEditor", () => {
  // 9 shot 200s = 1800s, windowSeconds mặc định 600 → 3 cửa sổ đúng 600s (3 shot/cửa sổ).
  const shots: DirectorShot[] = Array.from({ length: 9 }, (_, i) => shot(shotIdOf(i), i * 200, (i + 1) * 200));
  const channel = "chuyen-doi" as const;

  function fragmentFor(ids: string[], from: number, to: number) {
    return { shots: ids.map(windowShot), music: [{ from, to, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] }], sfx: [] };
  }

  it("gộp đủ shot đúng thứ tự, nhạc các cửa sổ nối liền khi mọi cửa sổ AI đều thành công", async () => {
    const provider = fakeProvider([
      fragmentFor(["s0000", "s0001", "s0002"], 0, 600),
      fragmentFor(["s0003", "s0004", "s0005"], 600, 1200),
      fragmentFor(["s0006", "s0007", "s0008"], 1200, 1800),
      FINAL_OK,
    ]);
    const result = await runFilmEditor({ shots, cues: [], channel, seconds: 1800, lessons: "", provider });

    expect(result.fixes).toEqual([]);
    expect(result.edl.shots.map((s) => s.shotId)).toEqual(shots.map((s) => s.id));
    expect(result.edl.music).toEqual([
      { from: 0, to: 600, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
      { from: 600, to: 1200, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
      { from: 1200, to: 1800, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
    ]);
    expect(result.model).toBe("fake-model");
  });

  it("AI lỗi ở cửa sổ 3 → cửa sổ đó dùng defaultEdl, fixes ghi rõ, 2 cửa sổ trước vẫn theo AI", async () => {
    const provider = fakeProvider([
      fragmentFor(["s0000", "s0001", "s0002"], 0, 600),
      fragmentFor(["s0003", "s0004", "s0005"], 600, 1200),
      new Error("hết quota tạm thời"),
      FINAL_OK,
    ]);
    const result = await runFilmEditor({ shots, cues: [], channel, seconds: 1800, lessons: "", provider });

    expect(result.fixes.some((f) => f.includes("1200") && f.includes("1800") && f.includes("hết quota tạm thời"))).toBe(true);
    const fallback = defaultEdl(shots, channel);
    const window3Ids = new Set(["s0006", "s0007", "s0008"]);
    for (const expectedShot of fallback.shots.filter((s) => window3Ids.has(s.shotId))) {
      expect(result.edl.shots.find((s) => s.shotId === expectedShot.shotId)).toEqual(expectedShot);
    }
    // 2 cửa sổ trước vẫn lấy từ AI (camera/grade mặc định dựng không giống EDL AI trả).
    expect(result.edl.shots.find((s) => s.shotId === "s0000")).toEqual(windowShot("s0000"));
  });

  it("AI hết quota mọi cửa sổ (và lượt cuối) → trả defaultEdl toàn bộ, không ném lỗi", async () => {
    const quotaErr = () => new QuotaExhaustedError("hết lượt hôm nay");
    const provider = fakeProvider([quotaErr(), quotaErr(), quotaErr(), quotaErr()]);

    const result = await runFilmEditor({ shots, cues: [], channel, seconds: 1800, lessons: "", provider });

    expect(result.edl).toEqual(defaultEdl(shots, channel));
    expect(result.fixes.length).toBeGreaterThan(0);
  });
});

describe("patchEdl", () => {
  const shots: DirectorShot[] = [shot(shotIdOf(0), 0, 10), shot(shotIdOf(1), 10, 20), shot(shotIdOf(2), 20, 30)];
  const channel = "chuyen-doi" as const;

  it("chỉ đổi shot trong issues, shot khác giữ nguyên tham chiếu giá trị", async () => {
    const oldEdl = defaultEdl(shots, channel);
    const issues: QcIssue[] = [
      { at: 10, until: 20, criterion: "pacing", severity: "minor", note: "chậm", suggestion: "tăng nhịp", shotIds: ["s0001"] },
    ];
    const fixedShot: EdlShot = {
      shotId: "s0001",
      emotion: "triumph",
      pace: "fast",
      camera: { move: "push_in", zoomFrom: 1.03, zoomTo: 1.1 },
      transitionIn: { type: "cut", seconds: 0.3 },
      grade: "fire",
      emphasis: [],
    };
    const provider = fakeProvider([{ shots: [fixedShot] }]);

    const patched = await patchEdl({ edl: oldEdl, issues, shots, cues: [], channel, lessons: "", provider });

    expect(patched.shots.find((s) => s.shotId === "s0001")).toEqual(fixedShot);
    expect(patched.shots.find((s) => s.shotId === "s0000")).toBe(oldEdl.shots[0]);
    expect(patched.shots.find((s) => s.shotId === "s0002")).toBe(oldEdl.shots[2]);
  });
});
