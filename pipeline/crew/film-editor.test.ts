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
function fakeProvider(results: Array<unknown | Error>): TextProvider & { generateJson: ReturnType<typeof vi.fn> } {
  const generateJson = vi.fn();
  for (const r of results) {
    if (r instanceof Error) generateJson.mockRejectedValueOnce(r);
    else generateJson.mockResolvedValueOnce(r);
  }
  return { name: "fake", lastModel: "fake-model", generateText: vi.fn(), generateJson } as unknown as TextProvider & { generateJson: ReturnType<typeof vi.fn> };
}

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
    // Kênh chuyện đời không có mở đầu trailer → không có lượt gọi AI thứ 4 (coldOpen/notes).
    expect(provider.generateJson).toHaveBeenCalledTimes(3);
    // aiWindows (fix round 2): bên gọi (render.ts) dựa vào số này để biết có nên lưu cache EDL không.
    expect(result.aiWindows).toBe(3);
  });

  it("AI bỏ sót một phần shot → vẫn tính là cửa sổ AI dựng, shot thiếu lấy dựng mặc định (không chặn video)", async () => {
    const provider = fakeProvider([fragmentFor(["s0000", "s0000"], 0, 600)]);
    const result = await runFilmEditor({ shots: shots.slice(0, 3), cues: [], channel, seconds: 600, lessons: "", provider });
    expect(result.aiWindows).toBe(1);
    expect(result.edl.shots[0]).toEqual(windowShot("s0000"));
    const fallback = defaultEdl(shots.slice(0, 3), channel);
    expect(result.edl.shots[1]).toEqual(fallback.shots[1]);
    expect(result.edl.shots[2]).toEqual(fallback.shots[2]);
  });

  it("một trường sai schema chỉ thay trường đó bằng mặc định, giữ các trường AI hợp lệ (run 47497063360: cả 6 cửa sổ bị bỏ)", async () => {
    const bad = { ...windowShot("s0000"), emotion: "rất buồn", emphasis: undefined, grade: "sepia_cold" };
    const provider = fakeProvider([{ shots: [bad], music: [], sfx: [] }]);
    const result = await runFilmEditor({ shots: shots.slice(0, 1), cues: [], channel, seconds: 200, lessons: "", provider });
    const fallback = defaultEdl(shots.slice(0, 1), channel).shots[0];
    expect(result.aiWindows).toBe(1);
    expect(result.edl.shots[0].emotion).toBe(fallback.emotion);
    expect(result.edl.shots[0].grade).toBe("sepia_cold");
    expect(result.edl.shots[0].pace).toBe("normal");
  });

  it("không tính danh sách ID trống quyết định là đã dựng", async () => {
    const provider = fakeProvider([{ shots: [{ shotId: "s0000" }], music: [], sfx: [] }]);
    const result = await runFilmEditor({ shots: shots.slice(0, 1), cues: [], channel, seconds: 200, lessons: "", provider });
    expect(result.aiWindows).toBe(0);
  });

  it("AI lỗi ở cửa sổ 3 → cửa sổ đó dùng defaultEdl, fixes ghi rõ, 2 cửa sổ trước vẫn theo AI", async () => {
    const provider = fakeProvider([
      fragmentFor(["s0000", "s0001", "s0002"], 0, 600),
      fragmentFor(["s0003", "s0004", "s0005"], 600, 1200),
      new Error("hết quota tạm thời"),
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
    // aiWindows = 2 (cửa sổ 1, 2 qua AI; cửa sổ 3 lỗi → dựng mặc định, không tính).
    expect(result.aiWindows).toBe(2);
  });

  it("AI hết quota ở cửa sổ 1 → không gọi AI nữa cho cửa sổ còn lại, trả defaultEdl toàn bộ, không ném lỗi", async () => {
    const provider = fakeProvider([new QuotaExhaustedError("hết lượt hôm nay")]);

    const result = await runFilmEditor({ shots, cues: [], channel, seconds: 1800, lessons: "", provider });

    expect(result.edl).toEqual(defaultEdl(shots, channel));
    expect(result.fixes.length).toBeGreaterThan(0);
    // Chỉ 1 lượt gọi AI (cửa sổ 1) — cửa sổ 2 và 3 bị bỏ qua, không gọi AI vô ích.
    expect(provider.generateJson).toHaveBeenCalledTimes(1);
    expect(result.fixes.some((f) => f.includes("bỏ qua AI"))).toBe(true);
    // aiWindows = 0: toàn bộ EDL là dựng mặc định — render.ts (fix round 2) KHÔNG lưu cache EDL này.
    expect(result.aiWindows).toBe(0);
  });

  it("mọi cửa sổ dùng cùng job film-editor, không phụ thuộc vị trí cửa sổ", async () => {
    const provider = fakeProvider([
      fragmentFor(["s0000", "s0001", "s0002"], 0, 600),
      fragmentFor(["s0003", "s0004", "s0005"], 600, 1200),
      fragmentFor(["s0006", "s0007", "s0008"], 1200, 1800),
    ]);
    await runFilmEditor({ shots, cues: [], channel, seconds: 1800, lessons: "", provider });
    const requests = provider.generateJson.mock.calls.map(([request]) => request);
    expect(requests.map((request) => request.job)).toEqual(["film-editor", "film-editor", "film-editor"]);
    expect(requests.every((request) => request.routes === undefined && request.role === undefined)).toBe(true);
  });

  it("kênh lịch sử: lượt mở đầu trailer cũng dùng job film-editor", async () => {
    const lichSuShots: DirectorShot[] = [shot(shotIdOf(0), 0, 15), shot(shotIdOf(1), 15, 30)];
    const provider = fakeProvider([fragmentFor(["s0000", "s0001"], 0, 30), { coldOpen: null, notes: "" }]);
    await runFilmEditor({ shots: lichSuShots, cues: [], channel: "lich-su", seconds: 30, lessons: "", provider });
    expect(provider.generateJson.mock.calls.map(([request]) => request.job)).toEqual(["film-editor", "film-editor"]);
  });

  it("nhạc cửa sổ 1 lố hết video → bị cắt về đúng biên cửa sổ 1, nhạc các cửa sổ sau vẫn còn", async () => {
    const leakyFragment = { shots: ["s0000", "s0001", "s0002"].map(windowShot), music: [{ from: 0, to: 1800, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] }], sfx: [] };
    const provider = fakeProvider([leakyFragment, fragmentFor(["s0003", "s0004", "s0005"], 600, 1200), fragmentFor(["s0006", "s0007", "s0008"], 1200, 1800)]);

    const result = await runFilmEditor({ shots, cues: [], channel, seconds: 1800, lessons: "", provider });

    expect(result.edl.music).toEqual([
      { from: 0, to: 600, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
      { from: 600, to: 1200, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
      { from: 1200, to: 1800, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
    ]);
  });
});

describe("patchEdl", () => {
  const shots: DirectorShot[] = [shot(shotIdOf(0), 0, 10), shot(shotIdOf(1), 10, 20), shot(shotIdOf(2), 20, 30)];
  const channel = "chuyen-doi" as const;

  it("chỉ đổi shot trong issues, shot khác giữ nguyên giá trị, failed=false khi AI thành công", async () => {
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

    const patched = await patchEdl({ edl: oldEdl, issues, shots, cues: [], channel, seconds: 30, lessons: "", provider });
    expect(provider.generateJson.mock.calls[0][0].job).toBe("technical-editor");

    expect(patched.failed).toBe(false);
    expect(patched.edl.shots.find((s) => s.shotId === "s0001")).toEqual(fixedShot);
    expect(patched.edl.shots.find((s) => s.shotId === "s0000")).toEqual(oldEdl.shots[0]);
    expect(patched.edl.shots.find((s) => s.shotId === "s0002")).toEqual(oldEdl.shots[2]);
  });

  it("từ chối bản sửa bỏ sót cảnh lỗi hoặc đổi cảnh ngoài phạm vi", async () => {
    const edl = defaultEdl(shots, channel);
    const issues: QcIssue[] = [{ at: 10, until: 20, criterion: "pacing", severity: "minor", note: "chậm", suggestion: "cắt sớm", shotIds: ["s0001"] }];
    const provider = fakeProvider([{ shots: [windowShot("s0000")] }]);
    const patched = await patchEdl({ edl, issues, shots, cues: [], channel, seconds: 30, lessons: "", provider });
    expect(patched).toEqual({ edl, failed: true });
  });

  it("bản sửa giữ nguyên quyết định cũ vẫn cần xử lý", async () => {
    const edl = defaultEdl(shots, channel);
    const issues: QcIssue[] = [{ at: 10, until: 20, criterion: "pacing", severity: "minor", note: "chậm", suggestion: "cắt sớm", shotIds: ["s0001"] }];
    const provider = fakeProvider([{ shots: [edl.shots[1]] }]);
    expect(await patchEdl({ edl, issues, shots, cues: [], channel, seconds: 30, lessons: "", provider })).toEqual({ edl, failed: true });
  });

  it("AI lỗi → giữ EDL CŨ cho shot bị nêu (không phải defaultEdl), báo failed=true", async () => {
    const oldEdl = defaultEdl(shots, channel);
    // Khác hẳn mặc định để phân biệt được "giữ EDL cũ" với "rơi về defaultEdl".
    const customOldShot: EdlShot = { ...oldEdl.shots[1], grade: "fire", emotion: "awe" };
    const editedOldEdl = { ...oldEdl, shots: oldEdl.shots.map((s, i) => (i === 1 ? customOldShot : s)) };
    const issues: QcIssue[] = [{ at: 10, until: 20, criterion: "pacing", severity: "minor", note: "n", suggestion: "s", shotIds: ["s0001"] }];
    const provider = fakeProvider([new Error("AI lỗi")]);

    const patched = await patchEdl({ edl: editedOldEdl, issues, shots, cues: [], channel, seconds: 30, lessons: "", provider });

    expect(patched.failed).toBe(true);
    expect(patched.edl.shots.find((s) => s.shotId === "s0001")).toEqual(customOldShot);
  });

  it("issues không khớp shot nào → không gọi AI, trả lại đúng EDL cũ, failed=false", async () => {
    const oldEdl = defaultEdl(shots, channel);
    const provider = fakeProvider([]);

    const patched = await patchEdl({ edl: oldEdl, issues: [], shots, cues: [], channel, seconds: 30, lessons: "", provider });

    expect(patched).toEqual({ edl: oldEdl, failed: false });
    expect(provider.generateJson).not.toHaveBeenCalled();
  });

  it("vòng sửa đẩy một phút đã đủ 3 ink vượt trần → kẹp lại toàn EDL, merge có ≤3 chuyển cảnh không-cut/phút", async () => {
    const lichSuShots: DirectorShot[] = [shot(shotIdOf(0), 0, 15), shot(shotIdOf(1), 15, 30), shot(shotIdOf(2), 30, 45), shot(shotIdOf(3), 45, 60)];
    const channelLichSu = "lich-su" as const;
    const inkShot = (shotId: string): EdlShot => ({
      shotId,
      emotion: "calm",
      pace: "normal",
      camera: { move: "hold", zoomFrom: 1.0, zoomTo: 1.02 },
      transitionIn: { type: "ink", seconds: 1.0 },
      grade: "sepia_warm",
      emphasis: [],
    });
    const baseEdl = defaultEdl(lichSuShots, channelLichSu);
    // Cả phút đầu (0-60s) đã có đúng 3 chuyển cảnh "ink" (biên maxNonCutPerMinute của lịch sử) ở s0000-s0002.
    const oldEdl = { ...baseEdl, shots: baseEdl.shots.map((s, i) => (i < 3 ? inkShot(s.shotId) : s)) };
    const issues: QcIssue[] = [{ at: 45, until: 60, criterion: "pacing", severity: "minor", note: "n", suggestion: "s", shotIds: ["s0003"] }];
    const patchedShot: EdlShot = { ...inkShot("s0003"), transitionIn: { type: "smoke", seconds: 1.0 } };
    const provider = fakeProvider([{ shots: [patchedShot] }]);

    const patched = await patchEdl({ edl: oldEdl, issues, shots: lichSuShots, cues: [], channel: channelLichSu, seconds: 60, lessons: "", provider });

    const nonCutInMinute = patched.edl.shots.filter((s) => s.transitionIn.type !== "cut").length;
    expect(nonCutInMinute).toBeLessThanOrEqual(3);
    // Shot sửa đẩy tổng lên 4 → bị kẹp về cut (3 "ink" trước đã chiếm hết trần).
    expect(patched.edl.shots.find((s) => s.shotId === "s0003")?.transitionIn.type).toBe("cut");
  });
});
