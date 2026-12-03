import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Shot } from "@/lib/story/storyboard";
import { validateTerrainPlan, renderTerrainScene, stopAfterFailure, TERRAIN_MAX_SECONDS_PER_VIDEO, terrainBudget, terrainEngines, threeTerrainBudget, TERRAIN_THREE_BUILD_CAP_MS, TERRAIN_THREE_MAX_SECONDS_PER_VIDEO, type KaggleTerrainJob, type ThreeTerrainJob } from "./scene-terrain";

const places = new Map([
  ["Tam Điệp, Ninh Bình", { lat: 20.15, lon: 105.9 }],
  ["Thăng Long, Hà Nội", { lat: 21.03, lon: 105.84 }],
]);
const shot: Shot = { kind: "terrain", from: 0, to: 2, start: 0, end: 9, camera: "pan", sfx: [], places: [...places.keys()], route: [...places.keys()] };
const base = { shot, places, dir: ".render/test", out: ".render/test/t.mp4" };
const scene = (over: { budget?: ReturnType<typeof terrainBudget>; places?: typeof places; runOnKaggle?: KaggleTerrainJob } = {}) => ({ ...base, budget: terrainBudget(), runOnKaggle: async () => {}, ...over });
const threeScene = (renderThree: ThreeTerrainJob, over: { budget?: ReturnType<typeof terrainBudget>; places?: typeof places } = {}) => ({ ...base, engine: "three" as const, budget: threeTerrainBudget(), renderThree, ...over });

describe("ngân sách địa hình 3D", () => {
  it("cộng dồn tới trần rồi hết chỗ", () => {
    const budget = terrainBudget();
    expect(budget.take(TERRAIN_MAX_SECONDS_PER_VIDEO - 1)).toBe(true);
    expect(budget.take(5)).toBe(false);
  });
});

describe("validateTerrainPlan", () => {
  it("validates complete routes and enabled capacity before rendering", () => {
    expect(() => validateTerrainPlan({ shots: [shot], places, engines: ["three"] })).not.toThrow();
    expect(() => validateTerrainPlan({ shots: [shot], places, engines: [] })).toThrow(/đang tắt/);
    expect(() => validateTerrainPlan({ shots: [{ ...shot, end: 601 }], places, engines: ["three"] })).toThrow(/601.*600/);
    expect(() => validateTerrainPlan({ shots: [shot], places: new Map(), engines: ["three"] })).toThrow(/Tam Điệp/);
  });
});

describe("chọn engine 3D", () => {
  it("mặc định three; kaggle; off", () => {
    expect(terrainEngines({})).toEqual(["three"]);
    expect(terrainEngines({ TERRAIN_ENGINE: "kaggle" })).toEqual(["kaggle"]);
    expect(terrainEngines({ TERRAIN_ENGINE: "off" })).toEqual([]);
  });

  it("TERRAIN_KAGGLE_FALLBACK=1 thêm Kaggle sau three; giá trị khác thì không", () => {
    expect(terrainEngines({ TERRAIN_KAGGLE_FALLBACK: "1" })).toEqual(["three", "kaggle"]);
    expect(terrainEngines({ TERRAIN_KAGGLE_FALLBACK: "0" })).toEqual(["three"]);
    expect(terrainEngines({ TERRAIN_ENGINE: "kaggle", TERRAIN_KAGGLE_FALLBACK: "1" })).toEqual(["kaggle"]);
  });
});

describe("ngân sách engine three", () => {
  it("600 giây cảnh/video", () => {
    const budget = threeTerrainBudget();
    expect(budget.take(TERRAIN_THREE_MAX_SECONDS_PER_VIDEO)).toBe(true);
    expect(budget.take(1)).toBe(false);
  });

  it("chỉ tính thời gian có cảnh địa hình đang dựng, kể cả khi các cảnh chạy song song", () => {
    let time = 0;
    const budget = terrainBudget(600, { wallMs: 100, now: () => time });
    expect(budget.take(5)).toBe(true);
    time = 20;
    expect(budget.take(5)).toBe(true);
    time = 50;
    budget.finish();
    time = 60;
    budget.finish();
    time = 900;
    expect(budget.take(5)).toBe(true);
    time = 941;
    expect(budget.take(5)).toBe(false);
  });

  it("quá trần 45 phút dựng thì từ chối dù còn giây", () => {
    let t = 0;
    const budget = terrainBudget(TERRAIN_THREE_MAX_SECONDS_PER_VIDEO, { wallMs: TERRAIN_THREE_BUILD_CAP_MS, now: () => t });
    expect(budget.take(5)).toBe(true);
    t = TERRAIN_THREE_BUILD_CAP_MS;
    expect(budget.take(5)).toBe(true);
    t = TERRAIN_THREE_BUILD_CAP_MS + 1;
    expect(budget.take(5)).toBe(false);
  });
});

describe("dựng cảnh địa hình 3D bằng three", () => {
  it("gọi job với dir/out, ghi config.json đúng schema, trả true", async () => {
    const { mkdtemp, readFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const dir = await mkdtemp(path.join(tmpdir(), "terrain-"));
    const renderThree = vi.fn(async () => {});
    expect(await renderTerrainScene({ ...threeScene(renderThree), dir, out: path.join(dir, "o.mp4") })).toBe(true);
    expect(renderThree).toHaveBeenCalledWith(expect.objectContaining({ dir, out: path.join(dir, "o.mp4") }));
    const config = JSON.parse(await readFile(path.join(dir, "config.json"), "utf8"));
    expect(config).toMatchObject({ seconds: 9, fps: 25, camera: "pan", route: [{ name: "Tam Điệp", battle: false }, { name: "Thăng Long" }] });
    expect(Object.keys(config).sort()).toEqual(["bbox", "camera", "fps", "route", "seconds", "textureH", "textureW", "title"]);
  });

  it("job ném lỗi (thiếu Chrome…) → false, không ném", async () => {
    expect(await renderTerrainScene(threeScene(async () => { throw new Error("Không có Chrome"); }))).toBe(false);
  });

  it("hết ngân sách / thiếu toạ độ → false, không gọi job", async () => {
    const renderThree = vi.fn(async () => {});
    const budget = terrainBudget(1);
    expect(await renderTerrainScene(threeScene(renderThree, { budget }))).toBe(false);
    expect(await renderTerrainScene(threeScene(renderThree, { places: new Map() }))).toBe(false);
    expect(renderThree).not.toHaveBeenCalled();
  });
});

describe("dựng cảnh địa hình 3D", () => {
  it("Kaggle lỗi → trả false, không ném (cảnh lùi về bản đồ 2D)", async () => {
    const runOnKaggle = vi.fn(async () => {
      throw new Error("Kaggle hết giờ GPU");
    });
    expect(await renderTerrainScene(scene({ runOnKaggle }))).toBe(false);
  });

  it("hết ngân sách 3D → trả false ngay, không gọi Kaggle", async () => {
    const budget = terrainBudget();
    budget.take(TERRAIN_MAX_SECONDS_PER_VIDEO);
    const runOnKaggle = vi.fn(async () => {});
    expect(await renderTerrainScene(scene({ budget, runOnKaggle }))).toBe(false);
    expect(runOnKaggle).not.toHaveBeenCalled();
  });

  it("không có địa danh nào tra được → trả false, không gọi Kaggle", async () => {
    const runOnKaggle = vi.fn(async () => {});
    expect(await renderTerrainScene(scene({ places: new Map(), runOnKaggle }))).toBe(false);
    expect(runOnKaggle).not.toHaveBeenCalled();
  });
});

describe("gửi việc 3D sang Kaggle", () => {
  it("chưa cấu hình Kaggle → ném lỗi rõ ràng (bên gọi lùi về bản đồ 2D)", async () => {
    const saved = process.env.KAGGLE_API_TOKEN;
    delete process.env.KAGGLE_API_TOKEN;
    const { kaggleTerrainJob } = await import("./scene-terrain");
    await expect(kaggleTerrainJob({ videoId: 1, log: () => {} })({ dir: ".render/x", framesDir: ".render/x/frames", shot })).rejects.toThrow(/Kaggle/i);
    if (saved) process.env.KAGGLE_API_TOKEN = saved;
  });
});

describe("cầu dao Kaggle", () => {
  it("hỏng một lần là mọi lượt sau trượt NGAY, không gọi Kaggle lại", async () => {
    const kaggle = vi.fn(async () => {
      throw new Error("Kernel 3D quá 20 phút");
    });
    const stopped: string[] = [];
    const job = stopAfterFailure(kaggle, (reason) => stopped.push(reason));
    await expect(job({ dir: "d", framesDir: "f", shot })).rejects.toThrow("quá 20 phút");
    await expect(job({ dir: "d", framesDir: "f", shot })).rejects.toThrow(/tắt cảnh 3D/i);
    await expect(job({ dir: "d", framesDir: "f", shot })).rejects.toThrow(/tắt cảnh 3D/i);
    expect(kaggle).toHaveBeenCalledTimes(1);
    expect(stopped).toHaveLength(1);
  });

  it("cầu dao mỗi engine độc lập, nhãn lỗi nêu đúng engine", async () => {
    const failing = vi.fn(async () => {
      throw new Error("không có Chrome");
    });
    const three = stopAfterFailure(failing, undefined, "three.js");
    const kaggle = stopAfterFailure(vi.fn(async () => {}));
    await expect(three({ dir: "d", framesDir: "f", shot })).rejects.toThrow("không có Chrome");
    await expect(three({ dir: "d", framesDir: "f", shot })).rejects.toThrow(/sau lần three\.js hỏng/);
    await kaggle({ dir: "d", framesDir: "f", shot });
    expect(failing).toHaveBeenCalledTimes(1);
  });

  it("chạy trơn thì không chặn lượt nào", async () => {
    const kaggle = vi.fn(async () => {});
    const job = stopAfterFailure(kaggle);
    await job({ dir: "d", framesDir: "f", shot });
    await job({ dir: "d", framesDir: "f", shot });
    expect(kaggle).toHaveBeenCalledTimes(2);
  });
});

it("accepts one located landmark only for an overview", () => {
  const single = { ...shot, route: ["Thăng Long, Hà Nội"] };
  expect(() => validateTerrainPlan({ shots: [single], places, engines: ["three"] })).toThrow();
  expect(() => validateTerrainPlan({ shots: [{ ...single, terrainOverview: true }], places, engines: ["three"] })).not.toThrow();
});
