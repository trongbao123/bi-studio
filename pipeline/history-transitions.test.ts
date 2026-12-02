import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Edl } from "@/lib/crew/edl";
import type { CrewRecorder } from "./crew";
import { duration, ffmpeg, ffmpegBytes } from "./ffmpeg";
import { cameraFilter, coldOpenFromEdl, joinWithTransitions, musicPlanFromEdl, planTransitions, runHistoryFilmEditor, sfxEventsFromEdl } from "./history-transitions";
import { HISTORY_MUSIC_MOODS } from "./history-audio";

// Film Editor hết quota/AI lỗi hoàn toàn — `runHistoryFilmEditor` PHẢI không ném (review round 1 I1).
vi.mock("./crew/film-editor", () => ({
  runFilmEditor: vi.fn(async () => {
    throw new Error("Hết lượt mọi AI cho việc này");
  }),
}));

const EDL_VERSION = 1;

/** EDL tối giản cho test — chỉ điền field đang được hàm dưới kiểm tra, còn lại giữ giá trị trung lập. */
function baseEdl(overrides: Partial<Edl> = {}): Edl {
  return {
    version: EDL_VERSION,
    shots: [],
    music: [],
    sfx: [],
    coldOpen: { shotIds: [], seconds: 0 },
    notes: "",
    ...overrides,
  };
}

function shotEntry(shotId: string, transitionIn: Edl["shots"][number]["transitionIn"]): Edl["shots"][number] {
  return {
    shotId,
    emotion: "calm",
    pace: "normal",
    camera: { move: "hold", zoomFrom: 1, zoomTo: 1.02 },
    transitionIn,
    grade: "sepia_warm",
    emphasis: [],
  };
}

describe("cameraFilter", () => {
  it("hold khớp đúng chuỗi zoompan cũ của renderer (z=1.02, giữa khung)", () => {
    const got = cameraFilter({ move: "hold", zoomFrom: 1, zoomTo: 1.02 }, 125, 1920, 1080);
    expect(got).toBe("zoompan=z=1.02:x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=125:s=1920x1080:fps=25");
  });

  it("push_in đổi zoom dần từ zoomFrom đến zoomTo, giữ ảnh ở giữa khung", () => {
    const got = cameraFilter({ move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 }, 100, 1920, 1080);
    expect(got).toContain("z='1.03+0.0900*on/100'");
    expect(got).toContain("x='(iw-iw/zoom)/2'");
  });

  it("pan_right lia máy sang phải, giữ zoom cố định ở zoomTo", () => {
    const got = cameraFilter({ move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 }, 100, 1920, 1080);
    expect(got).toContain("z=1.12");
    expect(got).toContain("x='(iw-iw/zoom)*on/100'");
  });
});

describe("planTransitions", () => {
  it("bỏ chuyển cảnh cut, chỉ giữ mực/khói/đen theo đúng vị trí cảnh đến", () => {
    const edl = baseEdl({
      shots: [
        shotEntry("s0000", { type: "cut", seconds: 0.4 }),
        shotEntry("s0001", { type: "ink", seconds: 0.4 }),
        shotEntry("s0002", { type: "cut", seconds: 0.4 }),
        shotEntry("s0003", { type: "dip_black", seconds: 0.5 }),
      ],
    });
    const plan = planTransitions(edl, ["a.mp4", "b.mp4", "c.mp4", "d.mp4"]);
    expect(plan).toEqual([
      { index: 1, type: "ink", seconds: 0.4 },
      { index: 3, type: "dip_black", seconds: 0.5 },
    ]);
  });

  it("shot đầu luôn bị bỏ dù AI gửi chuyển cảnh (không có cảnh trước để chồng)", () => {
    const edl = baseEdl({ shots: [shotEntry("s0000", { type: "ink", seconds: 0.4 })] });
    expect(planTransitions(edl, ["a.mp4"])).toEqual([]);
  });
});

describe("musicPlanFromEdl", () => {
  it("trả đúng đoạn, mood và gain của EDL, cắt theo độ dài video", () => {
    const edl = baseEdl({
      music: [
        { from: 0, to: 10, mood: "march", gain: 0.3, swellAt: [], dropAt: [] },
        { from: 10, to: 30, mood: "battle", gain: 0.5, swellAt: [], dropAt: [] },
      ],
    });
    const plan = musicPlanFromEdl(edl, 20);
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({ mood: "march", start: 0, end: 10, gain: 0.3 });
    expect(plan[1]).toMatchObject({ mood: "battle", start: 10, end: 20, gain: 0.5 });
    expect(plan[0].file).toMatch(/\.mp3$/);
  });

  it("mood lạ (ngoài kho nhạc) → nhãn mood TRẢ VỀ khớp đúng mood của bài đã chọn, không lệch nhãn (review round 1 minor)", () => {
    const edl = baseEdl({ music: [{ from: 0, to: 10, mood: "mood-khong-ton-tai", gain: 0.3, swellAt: [], dropAt: [] }] });
    const [segment] = musicPlanFromEdl(edl, 10);
    // Bài hát rơi về nhóm "calm" (fallback) — nhãn mood trả về PHẢI cùng là "calm", không giữ nguyên chuỗi lạ ban đầu.
    expect(segment.mood).toBe("calm");
    expect(HISTORY_MUSIC_MOODS[segment.mood]).toContain(path.basename(segment.file));
  });
});

describe("sfxEventsFromEdl", () => {
  it("trả thẳng danh sách sfx của EDL (đã kẹp biên kênh ở Film Editor)", () => {
    const edl = baseEdl({ sfx: [{ type: "drum", at: 1.2, duration: 1.6, gain: 1.3 }] });
    expect(sfxEventsFromEdl(edl)).toEqual(edl.sfx);
  });
});

describe("coldOpenFromEdl", () => {
  const shots = [
    { kind: "art" as const, from: 0, to: 1, start: 0, end: 5, camera: "hold" as const, sfx: [] },
    { kind: "map" as const, from: 1, to: 2, start: 5, end: 10, camera: "hold" as const, sfx: [] },
    { kind: "card" as const, from: 2, to: 3, start: 10, end: 15, camera: "hold" as const, sfx: [] },
  ];

  it("chọn đúng shot theo id Film Editor nêu, chia đều tổng giây (kẹp ở 2.5s/cảnh), nối liền từ 0", () => {
    const edl = baseEdl({ coldOpen: { shotIds: ["s0002", "s0000"], seconds: 5 } });
    const open = coldOpenFromEdl(edl, shots);
    expect(open).toHaveLength(2);
    expect(open[0].kind).toBe("card");
    expect(open[1].kind).toBe("art");
    expect(open[0].start).toBe(0);
    expect(open[0].end).toBe(2.5);
    expect(open[1].start).toBe(2.5);
    expect(open[1].end).toBe(5);
  });

  it("id lạ (không khớp shot nào) bị bỏ, không ném lỗi", () => {
    const edl = baseEdl({ coldOpen: { shotIds: ["s9999", "s0001"], seconds: 10 } });
    expect(coldOpenFromEdl(edl, shots).map((s) => s.kind)).toEqual(["map"]);
  });
});

describe("joinWithTransitions (ffmpeg thật)", () => {
  it("3 clip màu 2s, 1 chuyển cảnh ink 0.4s ở giữa → tổng độ dài vẫn 6.0±0.05s (chuyển cảnh không ăn giọng đọc)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "transitions-"));
    const colors = ["red", "green", "blue"];
    const files = await Promise.all(
      colors.map(async (color, i) => {
        const file = path.join(dir, `clip-${i}.mp4`);
        await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=320x180:d=2:r=25`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", file]);
        return file;
      }),
    );
    const out = path.join(dir, "joined.mp4");
    await joinWithTransitions(files, [{ index: 1, type: "ink", seconds: 0.4 }], out);
    expect(await duration(out)).toBeCloseTo(6.0, 1);
  }, 30_000);

  it("toàn cắt thẳng (không chuyển cảnh nào) → nối nguyên vẹn, độ dài bằng tổng các cảnh", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "transitions-cut-"));
    const files = await Promise.all(
      [0, 1].map(async (i) => {
        const file = path.join(dir, `cut-${i}.mp4`);
        await ffmpeg(["-f", "lavfi", "-i", "color=c=white:s=320x180:d=1:r=25", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", file]);
        return file;
      }),
    );
    const out = path.join(dir, "joined-cut.mp4");
    await joinWithTransitions(files, [], out);
    expect(await duration(out)).toBeCloseTo(2.0, 1);
  }, 30_000);

  it("không có cảnh nào → báo lỗi rõ ràng, không để ffmpeg tự crash khó hiểu (minor review round 1)", async () => {
    await expect(joinWithTransitions([], [], "/tmp/out.mp4")).rejects.toThrow(/không có cảnh/);
  });

  it(
    "4 cảnh, 2 chuyển cảnh KHÔNG LIỀN NHAU → tổng độ dài đúng (8s) và KHÔNG re-encode 'video đã ghép tới đây' " +
      "(mỗi cảnh chỉ bị re-encode nhiều nhất 1 lần — danh sách concat cuối liệt kê trực tiếp cảnh gốc + đoạn hoà/đoạn " +
      "cắt đầu, không có file 'tích luỹ' nào bị đưa vào làm nguồn cho chuyển cảnh kế — review round 1 C2)",
    async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "transitions-2x-"));
      const colors = ["red", "green", "blue", "yellow"];
      const files = await Promise.all(
        colors.map(async (color, i) => {
          const file = path.join(dir, `clip-${i}.mp4`);
          await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=320x180:d=2:r=25`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", file]);
          return file;
        }),
      );
      const out = path.join(dir, "joined.mp4");
      await joinWithTransitions(files, [{ index: 1, type: "ink", seconds: 0.4 }, { index: 3, type: "dip_black", seconds: 0.3 }], out);
      expect(await duration(out)).toBeCloseTo(8.0, 1);

      const concatList = await readFile(`${out}.txt`, "utf8");
      const listedFiles = concatList.split("\n").filter(Boolean).map((line) => line.replace(/^file '(.+)'$/, "$1"));
      // scene0 (prev của chuyển cảnh 1) và scene2 (prev của chuyển cảnh 3) đi THẲNG vào danh sách cuối, không
      // qua bước re-encode nào — đúng là cảnh GỐC, không phải một file "đã ghép" nào khác.
      expect(listedFiles).toContain(files[0].replace(/\\/g, "/"));
      expect(listedFiles).toContain(files[2].replace(/\\/g, "/"));
      // Không có file nào trong danh sách cuối là một chuyển cảnh/đoạn cắt LẤY NGUỒN từ một chuyển cảnh/đoạn cắt khác —
      // mọi file tạm chỉ mang tên `.blend<k>.mp4`/`.body<k>.mp4` của ĐÚNG MỘT scene gốc, không có `.acc`/`.run` (kiểu tích luỹ cũ).
      for (const file of listedFiles) expect(file).not.toMatch(/\.(acc|run)\d*\.mp4$/);
      expect(listedFiles).toHaveLength(6); // scene0, blend1, body1(scene1 cắt đầu), scene2, blend3, body3(scene3 cắt đầu)
    },
    30_000,
  );

  it("ink/smoke LAN RA THEO THỜI GIAN (mask động) — khung ở 25% và 75% chuyển cảnh khác nhau rõ (review round 1 I2)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "transitions-animate-"));
    const seconds = 1.2;
    const black = path.join(dir, "black.mp4");
    const white = path.join(dir, "white.mp4");
    await ffmpeg(["-f", "lavfi", "-i", "color=c=black:s=320x180:d=2:r=25", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", black]);
    await ffmpeg(["-f", "lavfi", "-i", "color=c=white:s=320x180:d=2:r=25", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", white]);
    const out = path.join(dir, "joined.mp4");
    await joinWithTransitions([black, white], [{ index: 1, type: "ink", seconds }], out);

    const grayAt = (t: number) => ffmpegBytes(["-i", out, "-ss", t.toFixed(3), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
    const meanOf = (buf: Buffer) => buf.reduce((sum, v) => sum + v, 0) / buf.length;
    const transitionStart = 2.0; // độ dài clip đen, chưa trừ gì — chuyển cảnh bắt đầu ngay khi clip đen "hết" trên timeline ghép.
    const early = meanOf(await grayAt(transitionStart + seconds * 0.25));
    const late = meanOf(await grayAt(transitionStart + seconds * 0.75));
    // Đen (0) → trắng (255): mask lan dần nên khung 75% phải SÁNG HƠN RÕ khung 25% — nếu mask tĩnh (không đổi
    // theo thời gian, lỗi review round 1), 2 khung sẽ gần giống nhau.
    expect(late - early).toBeGreaterThan(40);
  }, 30_000);
});

/** Tay cầm `CrewRecorder` giả: ghi lại role đã `start`, `fail()` là spy, không cần DB thật. */
function fakeRecorder() {
  const failed: { role: string; err: unknown }[] = [];
  const recorder = {
    start: vi.fn(async (role: string) => ({
      done: vi.fn(async () => {}),
      returned: vi.fn(async () => {}),
      fail: vi.fn(async (err: unknown) => {
        failed.push({ role, err });
      }),
      skip: vi.fn(async () => {}),
    })),
  } as unknown as CrewRecorder;
  return { recorder, failed };
}

describe("runHistoryFilmEditor — KHÔNG BAO GIỜ làm hỏng video (review round 1 I1)", () => {
  it("Film Editor lỗi toàn bộ (AI hết quota) → trả về defaultEdl, cảnh báo job.fail, KHÔNG ném", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "film-editor-fail-"));
    const { recorder, failed } = fakeRecorder();
    const shots = [{ kind: "card" as const, from: 0, to: 1, start: 0, end: 5, camera: "hold" as const, sfx: [] }];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await runHistoryFilmEditor({ shots, cues: [], seconds: 5, dir, recorder, ctx: {} });

    expect(result.edl.shots).toHaveLength(1);
    expect(result.edl).toEqual(result.baseline); // lỗi toàn bộ → edl thật = baseline (defaultEdl)
    expect(failed).toHaveLength(1);
    expect(failed[0].role).toBe("film-editor");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("ink/smoke KHÔNG lệch màu (review round 2 I2: mask chroma cố định 50% làm đỏ→xanh lam ra tím)", () => {
  it("chuyển cảnh đỏ → xanh lam: khung đầu đoạn hoà gần đỏ, khung cuối gần xanh lam, không có khung tím giữa dải", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "transitions-chroma-"));
    const seconds = 1.0;
    const red = path.join(dir, "red.mp4");
    const blue = path.join(dir, "blue.mp4");
    await ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=320x180:d=2:r=25", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", red]);
    await ffmpeg(["-f", "lavfi", "-i", "color=c=blue:s=320x180:d=2:r=25", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", blue]);
    const out = path.join(dir, "joined.mp4");
    await joinWithTransitions([red, blue], [{ index: 1, type: "ink", seconds }], out);

    const rgbAt = async (t: number) => {
      const buf = await ffmpegBytes(["-i", out, "-ss", t.toFixed(3), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
      let r = 0, g = 0, b = 0;
      const pixels = buf.length / 3;
      for (let i = 0; i < buf.length; i += 3) {
        r += buf[i];
        g += buf[i + 1];
        b += buf[i + 2];
      }
      return { r: r / pixels, g: g / pixels, b: b / pixels };
    };

    const transitionStart = 2.0;
    const samples = [0.05, 0.3, 0.5, 0.7, 0.95].map((frac) => transitionStart + seconds * frac);
    const rgbs = await Promise.all(samples.map(rgbAt));

    // Đầu đoạn hoà gần đỏ (R cao, B thấp), cuối gần xanh lam (R thấp, B cao) — không còn hằng số cb/cr=128.
    expect(rgbs[0].r).toBeGreaterThan(200);
    expect(rgbs[0].b).toBeLessThan(60);
    expect(rgbs.at(-1)!.b).toBeGreaterThan(200);
    expect(rgbs.at(-1)!.r).toBeLessThan(60);

    // Không có khung nào "tím" (R và B cùng cao giữa dải, dấu hiệu chroma trộn cố định 50% bất kể tiến độ sáng).
    for (const { r, b } of rgbs) expect(Math.min(r, b)).toBeLessThan(90);

    // Đơn điệu: R giảm dần, B tăng dần theo thời gian (không có bước nhảy/đảo chiều do mask màu lệch khỏi mask sáng).
    for (let i = 1; i < rgbs.length; i++) {
      expect(rgbs[i].r).toBeLessThanOrEqual(rgbs[i - 1].r + 5);
      expect(rgbs[i].b).toBeGreaterThanOrEqual(rgbs[i - 1].b - 5);
    }
  }, 30_000);

  const CHROMA_W = 320;
  const CHROMA_H = 180;

  /** Khung YUV420p thô ở giây `t` — tách riêng 3 plane để so khớp vị trí điểm ảnh giữa kênh sáng và kênh màu. */
  async function yuv420pAt(file: string, t: number): Promise<{ y: Buffer; cb: Buffer; cr: Buffer }> {
    const buf = await ffmpegBytes(["-i", file, "-ss", t.toFixed(3), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"]);
    const ySize = CHROMA_W * CHROMA_H;
    const cSize = (CHROMA_W / 2) * (CHROMA_H / 2);
    return { y: buf.subarray(0, ySize), cb: buf.subarray(ySize, ySize + cSize), cr: buf.subarray(ySize + cSize, ySize + 2 * cSize) };
  }

  it(
    "mask màu KHỚP ĐÚNG VỊ TRÍ mask sáng — không lệch toạ độ Cb/Cr sang 1/4 góc trên-trái texture (review round 3)",
    async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "transitions-chroma-align-"));
      const seconds = 1.0;
      const red = path.join(dir, "red.mp4");
      const blue = path.join(dir, "blue.mp4");
      await ffmpeg(["-f", "lavfi", "-i", `color=c=red:s=${CHROMA_W}x${CHROMA_H}:d=2:r=25`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", red]);
      await ffmpeg(["-f", "lavfi", "-i", `color=c=blue:s=${CHROMA_W}x${CHROMA_H}:d=2:r=25`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", blue]);
      const out = path.join(dir, "joined.mp4");
      await joinWithTransitions([red, blue], [{ index: 1, type: "ink", seconds }], out);

      // Tham chiếu đỏ thuần (t=0.5, còn trong đoạn đỏ nguyên) và xanh lam thuần (t=3.5, đã qua hết đoạn hoà) —
      // đo NGAY TRÊN `out` (cùng một pipeline giải mã) nên không phụ thuộc hằng số BT.601/BT.709 nào.
      const pureRed = await yuv420pAt(out, 0.5);
      const pureBlue = await yuv420pAt(out, 3.5);
      // Giữa đoạn hoà [2,3)s — texture mực còn đang lan, tỉ lệ trộn khác nhau rõ theo từng điểm ảnh (không phải 0/1 đồng loạt).
      const mid = await yuv420pAt(out, 2.5);

      const chromaW = CHROMA_W / 2;
      const chromaH = CHROMA_H / 2;
      const tolerance = 0.3; // dung sai tỉ lệ trộn 0..1 (nén lossy + nội suy bilinear của geq)
      let checked = 0;
      let sumAbsDiff = 0;
      for (let cy = 8; cy < chromaH - 8; cy += 12) {
        for (let cx = 8; cx < chromaW - 8; cx += 12) {
          const lx = 2 * cx;
          const ly = 2 * cy;
          const yIdx = ly * CHROMA_W + lx;
          const cIdx = cy * chromaW + cx;
          // Tỉ lệ trộn suy từ MỖI kênh riêng (0 = hệt đỏ, 1 = hệt xanh lam) — kênh sáng và 2 kênh màu PHẢI đồng ý
          // nhau TẠI ĐÚNG ĐIỂM ẢNH NÀY, vì cả ba đọc cùng một giá trị ngưỡng mask (`maskFor`) ở cùng toạ độ thật.
          const wy = (mid.y[yIdx] - pureRed.y[yIdx]) / (pureBlue.y[yIdx] - pureRed.y[yIdx]);
          const wcb = (mid.cb[cIdx] - pureRed.cb[cIdx]) / (pureBlue.cb[cIdx] - pureRed.cb[cIdx]);
          const wcr = (mid.cr[cIdx] - pureRed.cr[cIdx]) / (pureBlue.cr[cIdx] - pureRed.cr[cIdx]);
          expect(Math.abs(wy - wcb)).toBeLessThan(tolerance);
          expect(Math.abs(wy - wcr)).toBeLessThan(tolerance);
          sumAbsDiff += Math.abs(wy - wcb) + Math.abs(wy - wcr);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(20); // lưới mẫu đủ dày để không "may mắn" qua được vài điểm lẻ
      // Trung bình lệch phải nhỏ hẳn so với `tolerance` — mask lệch toạ độ (round 3) kéo trung bình lên gần/vượt dung sai.
      expect(sumAbsDiff / (checked * 2)).toBeLessThan(0.15);
    },
    30_000,
  );
});
