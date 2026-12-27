import { mkdtemp, readdir, rm, truncate, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { radioSceneryPrompt } from "./radio-story";
import { RadioScene } from "./enums/RadioScene.enum";
import { RadioImportStatus } from "@/lib/radio-library-types";
import { WebArtistPendingError } from "@/lib/web-artist/web-artist";
import { ffmpeg } from "./ffmpeg";
import { drawImage } from "./images";
import { LIFE_NARRATOR_PORTRAIT } from "@/lib/story/constants/visual-format.constant";
import { planRadioSegments, prepareRadioAssets, radioPortraitPrompt, resolveRadioStock, selectRadioClip } from "./radio-assets";

vi.mock("./images", async (original) => ({ ...(await original<typeof import("./images")>()), drawImage: vi.fn() }));
vi.mock("./radio-library", async (original) => ({ ...(await original<typeof import("./radio-library")>()), loadRadioCatalog: async () => [] }));
vi.mock("./ffmpeg", () => ({ duration: vi.fn().mockResolvedValue(16), ffmpeg: vi.fn().mockResolvedValue(undefined) }));

afterEach(() => vi.unstubAllGlobals());

function video(id: number, seconds = 18, width = 1920, height = 1080) {
  return { id, duration: seconds, user: "Lan", tags: "village, countryside",
    pageURL: `https://pixabay.com/videos/id-${id}/`,
    videos: { medium: { width, height, thumbnail: `https://cdn.pixabay.com/video/${id}.jpg`, url: `https://cdn.pixabay.com/video/${id}.mp4` } } };
}

function segment(text: string) {
  return planRadioSegments({ seconds: 120, cues: [{ start: 0, end: 120, text }] })[0];
}

it("AC-2 accepts only landscape full-HD footage lasting at least 15 seconds", () => {
  const invalid = [video(1, 18, 1080, 1920), video(2, 14), video(4, 20, 1280, 720)];
  expect(selectRadioClip(invalid)).toBeUndefined();
  expect(selectRadioClip([...invalid, video(3)])).toMatchObject({ id: 3, link: "https://cdn.pixabay.com/video/3.mp4" });
});

it("AC-2 segments cover the narration and select scenery from the matching cue window", () => {
  const segments = planRadioSegments({ seconds: 365, cues: [
    { start: 0, end: 20, text: "Tôi về bên cánh đồng lúa." },
    { start: 240, end: 250, text: "Quay lại hành lang bệnh viện." },
  ] });
  expect(segments).toHaveLength(2);
  expect(segments[0].query).toMatch(/rice/);
  expect(segments[1].query).toMatch(/hospital/);
  expect(segments.reduce((total, segment) => total + segment.seconds, 0)).toBe(365);
});

it("AC-2 rotates fixed scene clips before enrichment and falls back on quota failure", async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), "radio-stock-"));
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", fetcher);
  const clips = [1, 2].map(id => ({ id, pageURL: video(id).pageURL, scene: "rice", seconds: 20 }));
  const input = { cacheDir, libraryDir: cacheDir, log: vi.fn(), segments: Array(5).fill(segment("Đồng lúa.")) };
  try {
    await writeFile(path.join(cacheDir, "manifest.json"), JSON.stringify({ clips }));
    for (const clip of clips) {
      await writeFile(path.join(cacheDir, `${clip.id}.mp4`), "clip");
    }
    const fixed = await resolveRadioStock({ ...input, apiKey: "" });
    expect(fixed.backgrounds.map(item => path.basename(item.file!))).toEqual(["1.mp4", "2.mp4", "1.mp4", "2.mp4", "1.mp4"]);
    const firstClips = new Set<string | undefined>();
    for (const storySeed of ["one", "two", "three", "four"]) {
      const seeded = { ...input, apiKey: "", storySeed };
      const run = await resolveRadioStock(seeded);
      expect(await resolveRadioStock(seeded)).toEqual(run);
      firstClips.add(run.backgrounds[0].file);
    }
    expect(firstClips.size).toBe(2);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await resolveRadioStock({ ...input, apiKey: "test" })).toEqual(fixed);
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
});

it("AC-2 supplements a completed library cycle and persists the quota reset across renders", async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), "radio-supplement-"));
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ hits: [video(77)] }, { headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "60" } }))
    .mockResolvedValueOnce(new Response("mocked-video"));
  vi.stubGlobal("fetch", fetcher);
  const rice = segment("Ruộng lúa.");
  const clips = [1, 2].map(id => ({ id, pageURL: video(id).pageURL, scene: "rice", seconds: 20 }));
  const request = { cacheDir, libraryDir: cacheDir, apiKey: "test", log: vi.fn() };
  try {
    await writeFile(path.join(cacheDir, "manifest.json"), JSON.stringify({ clips }));
    for (const clip of clips) {
      await writeFile(path.join(cacheDir, `${clip.id}.mp4`), "fixed");
    }
    const result = await resolveRadioStock({ ...request, segments: [rice, rice, rice, rice] });
    expect(result.backgrounds.map(item => path.basename(item.file!))).toEqual(["1.mp4", "2.mp4", "77.mp4", "1.mp4"]);
    const limited = await resolveRadioStock({ ...request, segments: [segment("Đầu chợ")] });
    expect(limited.backgrounds[0].file).toBe(path.join(cacheDir, "1.mp4"));
    expect(request.log).toHaveBeenCalledWith(expect.stringContaining("chờ đặt lại hạn mức"));
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
});

it("AC-2 lấy mẫu nền và bối cảnh phòng thu từ pack đã nạp", () => {
  expect(radioSceneryPrompt(new Set(["street market"]))).toBe("[image.radio_scenery] street market");
  expect(radioSceneryPrompt(new Set(["street market", "river landscape"]))).toBe("[image.radio_scenery] [image.radio_studio_setting]");
});

it("VOICE-NORTH AC-2 [YC-5] radio portrait is always the middle-aged male narrator, never the protagonist's gender, age or look", () => {
  const portrait = radioPortraitPrompt();
  expect(portrait).toContain("[image.radio_portrait]");
  expect(portrait).toContain(LIFE_NARRATOR_PORTRAIT);
  expect(portrait).not.toMatch(/female|woman|elderly/iu);
});

it("CH42-VOICE AC-2 [YC-1] chân dung theo người kể của bản thu, không dùng ông trung niên", async () => {
  const recordedNarrator = { gender: "female", age: 63 } as const;
  const portrait = radioPortraitPrompt(recordedNarrator);
  expect(portrait).toMatch(/woman around 63 years old/u);
  expect(portrait).not.toContain(LIFE_NARRATOR_PORTRAIT);
  const base = await radioRender();
  webDrawImage();
  try {
    const error = await prepareRadioAssets({ ...base, recordedNarrator }).catch((e: unknown) => e) as WebArtistPendingError;
    expect(error.requests[0].prompt).toBe(portrait);
  } finally {
    await rm(base.dir, { recursive: true, force: true });
  }
});

it("VOICE-NORTH AC-2 [YC-5] the drawn portrait request carries the narrator, not the protagonist look, for a female elder story", async () => {
  const base = await radioRender();
  const render = { ...base, characterLook: "elderly woman, grey bun, áo bà ba", outline: "Người kể: bà Lài, 68 tuổi", narrator: { gender: "female", age: 68 } };
  webDrawImage();
  try {
    const error = await prepareRadioAssets(render).catch((e: unknown) => e) as WebArtistPendingError;
    const [portrait] = error.requests;
    expect(portrait.file).toMatch(/radio-narrator-/);
    expect(portrait.prompt).toBe(radioPortraitPrompt());
    expect(portrait.prompt).not.toContain("grey bun");
  } finally {
    await rm(render.dir, { recursive: true, force: true });
  }
});

it("AC-3 retries a failed download and reuses the completed clip across renders", async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), "radio-cache-"));
  const search = () => Response.json({ hits: [video(77)] });
  const fetcher = vi.fn()
    .mockResolvedValueOnce(search())
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response("mocked-video"));
  vi.stubGlobal("fetch", fetcher);
  const input = { cacheDir, log: vi.fn(), apiKey: "test-only", segments: [segment("Đồng lúa")] };
  try {
    expect((await resolveRadioStock(input)).backgrounds).toEqual([{ seconds: 120 }]);
    const recovered = await resolveRadioStock(input);
    expect(recovered.backgrounds[0].file).toBe(path.join(cacheDir, "77.mp4"));
    expect(recovered.stockCredit).toContain("Lan");
    expect(await resolveRadioStock(input)).toEqual(recovered);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(new URL(fetcher.mock.calls[0][0]).searchParams.get("key")).toBe("test-only");
    expect(fetcher.mock.calls[2][1].headers).toBeUndefined();
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
});

it("AC-3 rejects an external media redirect before contacting its destination", async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), "radio-redirect-"));
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ hits: [video(88)] }))
    .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } }));
  vi.stubGlobal("fetch", fetcher);
  try {
    const stock = await resolveRadioStock({
      cacheDir, apiKey: "test-only", log: vi.fn(), segments: [segment("Đồng lúa")],
    });
    expect(stock.backgrounds).toEqual([{ seconds: 120 }]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
});

it.each([
  ["Ở nhà cũng vui dù năm nay tôi chưa về quê.", "village"],
  ["Tôi còn đợi trong phòng khám. Ngoài đồng lúa, người ta ra ruộng gặt lúa.", "rice"],
  ["Mưa rơi ngoài hiên.", "rain"],
  ["Tôi nấu ăn trong bếp.", "kitchen"],
  ["Bà đi chùa.", "temple"],
  ["Tôi đứng đợi đầu chợ.", "market"],
  ["Trời đổ mưa.", "rain"],
  ["Chúng tôi qua sông.", "river"],
  ["Ruộng lúa xanh rì.", "rice"],
  ["Bọn trẻ chơi ngoài sân.", "house"],
  ["Về làng cũ.", "village"],
])("AC-3 context counts complete Vietnamese phrases in the narration: %s", (text, scenery) => {
  const [segment] = planRadioSegments({ seconds: 120, cues: [{ start: 0, end: 120, text }] });
  expect(segment.query).toContain(scenery);
});

it.each(["bệnh viện", "đồng lúa", "phố đêm", "mưa", "chợ", "sông", "bến đò", "nhà cũ"])(
  "AC-3 rejects scenery keyword fragments at either word boundary: %s", (keyword) => {
    const [segment] = planRadioSegments({
      seconds: 120, cues: [{ start: 0, end: 120, text: `x${keyword}, ${keyword}y` }],
    });
    expect(segment.query).toContain("village");
  },
);

it.each([
  "Mẹ dãi nắng dầm mưa.", "Bao năm mưa nắng.", "Cô quen ăn chùa, làm chùa.",
  "Con cá bị chê là thứ hàng chợ.", "Dù sông cạn đá mòn.", "Ông là đầu bếp nổi tiếng.",
  "Cha từng làm nghề muối, phơi mình trên ruộng muối.",
])("AC-3 does not infer a place from an idiom or occupation: %s", text => {
  expect(segment(text).scene).toBe("village");
});

it("AC-3 reports an absent library and key once when repeated scenes use stills", async () => {
  const log = vi.fn();
  const request = { log, apiKey: "", cacheDir: tmpdir(), segments: Array(4).fill(segment("Bệnh viện.")) };
  const stock = await resolveRadioStock(request);
  expect(stock.backgrounds.every(item => !item.file)).toBe(true);
  expect(log.mock.calls.filter(([line]) => line.includes("RADIO_LIBRARY_DIR"))).toHaveLength(1);
  expect(log.mock.calls.filter(([line]) => line.includes("PIXABAY_API_KEY"))).toHaveLength(1);
});

it("AC-3 reports a cross-scene fallback once for repeated scenes", async () => {
  const libraryDir = await mkdtemp(path.join(tmpdir(), "radio-substitute-"));
  const log = vi.fn();
  try {
    const clips = [{ id: 1, pageURL: video(1).pageURL, scene: "rice", seconds: 20 }];
    await writeFile(path.join(libraryDir, "manifest.json"), JSON.stringify({ clips }));
    await writeFile(path.join(libraryDir, "1.mp4"), "fixed");
    const stock = await resolveRadioStock({ libraryDir, cacheDir: libraryDir, log, apiKey: "",
      segments: Array(4).fill(segment("Bệnh viện.")) });
    expect(stock.backgrounds.every(item => item.file?.endsWith("1.mp4"))).toBe(true);
    expect(log.mock.calls.filter(([line]) => line.includes("hospital") && line.includes("rice"))).toHaveLength(1);
  } finally {
    await rm(libraryDir, { recursive: true, force: true });
  }
});


it("AC-3 ignores làng nhàng when ranking locations", () => {
  expect(segment("Ông bảo tôi làng nhàng, lúc nào cũng làng nhàng. Tôi ở bệnh viện.").scene).toBe("hospital");
});

it.each([["Mưa.", "rain"], ["Chùa.", "temple"], ["Chợ.", "market"], ["Bếp.", "kitchen"]])(
  "AC-3 accepts a location label standing on its own: %s", (text, scene) => {
    expect(segment(text).scene).toBe(scene);
  },
);


it("AC-3 repairs a damaged receipt with a fresh response and caches empty hits", async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), "radio-receipt-"));
  try {
    const fetcher = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ hits: [] })));
    vi.stubGlobal("fetch", fetcher);
    const input = { cacheDir, log: vi.fn(), apiKey: "test-only", segments: [segment("Đầu chợ")] };
    await resolveRadioStock(input);
    const [receipt] = await readdir(cacheDir);
    await writeFile(path.join(cacheDir, receipt), "{");
    await resolveRadioStock(input);
    await resolveRadioStock(input);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
});

it("AC-2 applies the DB scene before rotation and excludes disabled IDs from cached Pixabay hits and cross-scene fallback", async () => {
  const libraryDir = await mkdtemp(path.join(tmpdir(), "radio-catalog-"));
  const clips = [1, 2, 3].map(id => ({ id, pageURL: video(id).pageURL, scene: "rice", seconds: 20 }));
  const catalog = [
    { id: 1, scene: RadioScene.Rice, disabled: true, status: RadioImportStatus.Ready },
    { id: 2, scene: RadioScene.Hospital, disabled: false, status: RadioImportStatus.Ready },
    { id: 3, scene: RadioScene.Rice, disabled: false, status: RadioImportStatus.Pending },
  ];
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ hits: [video(1), video(2), video(3)] })));
  vi.stubGlobal("fetch", fetcher);
  try {
    await writeFile(path.join(libraryDir, "manifest.json"), JSON.stringify({ clips }));
    for (const clip of clips) {
      await writeFile(path.join(libraryDir, `${clip.id}.mp4`), "fixed");
    }
    const request = { libraryDir, cacheDir: libraryDir, catalog, apiKey: "test", log: vi.fn(),
      segments: [segment("Bệnh viện."), segment("Đồng lúa.")] };
    const selected = await resolveRadioStock(request);
    expect(selected.backgrounds.map(item => item.file)).toEqual(Array(2).fill(path.join(libraryDir, "2.mp4")));
    expect(selected.radioClipIds).toEqual([2, 2]);
    expect(request.log).toHaveBeenCalledWith(expect.stringContaining("rice → hospital"));
    const allDisabled = catalog.map(clip => ({ ...clip, disabled: true }));
    const empty = await resolveRadioStock({ ...request, catalog: allDisabled });
    expect(empty.backgrounds.every(item => !item.file)).toBe(true);
  } finally {
    await rm(libraryDir, { recursive: true, force: true });
  }
});

it("AC-3 pins a supplement for rendering, registers its original metadata, and evicts the oldest clip", async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), "radio-cache-limit-"));
  const renderDir = await mkdtemp(path.join(tmpdir(), "radio-active-render-"));
  const registerSupplement = vi.fn().mockResolvedValue(true);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ hits: [video(77)] })));
  try {
    const oldest = path.join(cacheDir, "91.mp4");
    await writeFile(oldest, "");
    await truncate(oldest, 5 * 1024 ** 3);
    await utimes(oldest, 1, 1);
    await writeFile(path.join(cacheDir, "77.mp4"), "cached");
    const request = { cacheDir, renderDir, registerSupplement, log: vi.fn(), apiKey: "test", segments: [segment("Đồng lúa")] };
    const stock = await resolveRadioStock(request);
    expect(stock.radioClipIds).toEqual([77]);
    expect(path.dirname(stock.backgrounds[0].file!)).toBe(renderDir);
    expect(registerSupplement).toHaveBeenCalledWith(expect.objectContaining({
      id: 77, scene: RadioScene.Rice, seconds: 18, posterUrl: video(77).videos.medium.thumbnail,
    }));
    expect(await readdir(cacheDir)).not.toContain("91.mp4");
    registerSupplement.mockResolvedValue(false);
    expect((await resolveRadioStock(request)).radioClipIds).toEqual([]);
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
    await rm(renderDir, { recursive: true, force: true });
  }
});

/** Ảnh JPEG giả đủ lớn để qua kiểm tra file. */
const FAKE_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20_000)]);

/** Bối cảnh một truyện radio không có stock nền (không PIXABAY_API_KEY, không thư viện). */
async function radioRender() {
  const dir = await mkdtemp(path.join(tmpdir(), "radio-web-"));
  vi.stubEnv("PIXABAY_API_KEY", "");
  vi.stubEnv("RADIO_LIBRARY_DIR", "");
  vi.stubEnv("RADIO_STOCK_CACHE_DIR", path.join(dir, "stock"));

  return { dir, story: "Tôi về bên cánh đồng lúa.", outline: "", characterLook: "áo nâu", seconds: 60, cues: [{ start: 0, end: 60, text: "Tôi về bên cánh đồng lúa." }], log: vi.fn() };
}

/** drawImage giả như extension: ảnh đã có file hợp lệ thì thôi, chưa có thì ném sentinel. */
function webDrawImage() {
  vi.mocked(drawImage).mockImplementation(async (prompt, file, opts) => {
    const existing = await readdir(path.dirname(file));
    if (existing.includes(path.basename(file))) {
      return undefined;
    }

    throw new WebArtistPendingError([{ file, prompt, width: opts.width, height: opts.height }]);
  });
}

it("radio web: chưa có ảnh nào → một sentinel gom đủ ảnh người kể và ảnh phong cảnh", async () => {
  const render = await radioRender();
  webDrawImage();
  try {
    const error = await prepareRadioAssets(render).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WebArtistPendingError);
    const files = (error as WebArtistPendingError).requests.map((request) => path.basename(request.file));
    expect(files).toHaveLength(2);
    expect(files[0]).toMatch(/^radio-narrator-.+\.jpg$/);
    expect(files[1]).toMatch(/^radio-scenery-.+\.jpg$/);
  } finally {
    await rm(render.dir, { recursive: true, force: true });
  }
});

it("radio web: đã có ảnh người kể (extension đẩy lên) → dựng png, chỉ còn chờ ảnh phong cảnh, không rơi nền phòng thu", async () => {
  const render = await radioRender();
  webDrawImage();
  vi.mocked(ffmpeg).mockImplementation(async (args: string[]) => writeFile(args[args.length - 1], FAKE_JPEG));
  try {
    const first = await prepareRadioAssets(render).catch((e: unknown) => e) as WebArtistPendingError;
    const portraitJpg = first.requests[0].file;
    await writeFile(portraitJpg, FAKE_JPEG);
    const second = await prepareRadioAssets(render).catch((e: unknown) => e);
    expect(second).toBeInstanceOf(WebArtistPendingError);
    expect((second as WebArtistPendingError).requests.map((request) => path.basename(request.file))).toEqual([expect.stringMatching(/^radio-scenery-/)]);
    expect((await readdir(render.dir)).some((name) => /^radio-narrator-.+\.png$/.test(name))).toBe(true);
  } finally {
    await rm(render.dir, { recursive: true, force: true });
  }
});

it("radio web: đủ cả hai ảnh → chạy tiếp bình thường với ảnh phong cảnh do extension vẽ", async () => {
  const render = await radioRender();
  webDrawImage();
  vi.mocked(ffmpeg).mockImplementation(async (args: string[]) => writeFile(args[args.length - 1], FAKE_JPEG));
  try {
    const first = await prepareRadioAssets(render).catch((e: unknown) => e) as WebArtistPendingError;
    for (const request of first.requests) {
      await writeFile(request.file, FAKE_JPEG);
    }
    const ready = await prepareRadioAssets(render);
    expect(path.basename(ready.fallbackImage!)).toMatch(/^radio-scenery-.+\.jpg$/);
    expect(ready.imagesUsed).toBe(2);
  } finally {
    await rm(render.dir, { recursive: true, force: true });
  }
});
