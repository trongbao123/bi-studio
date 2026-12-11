import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, beforeEach, afterEach, it, vi } from "vitest";
import type { ArtImage } from "./scene-art";
import { scenesToShots, type Shot } from "@/lib/story/storyboard";
import type { CrewJobCtx, CrewRecorder } from "./crew";
import { Tracker } from "./progress";
import { buildHistoryVideo, cardShotFor, historyQc, pickSceneRenderer, realRenderers, type SceneRenderers } from "./history-render";
import { HISTORY_TEMPO } from "@/lib/story/history";
import { alignTextsHash, chunksOf, withAlignedCues } from "./tts-kaggle";
import { narrate as mockedNarrate, prefetchNarration } from "./render";
import { runQcAndRevise as mockedRunQcAndRevise } from "./crew/revision";
import { notify as mockedNotify } from "@/lib/notify";
import { runHistoryFilmEditor } from "./history-transitions";
import { ffmpeg } from "./ffmpeg";
import { ensureRelease, uploadAsset } from "./release";
import { drawImage as mockedDrawImage } from "./images";
import { pickArtwork as mockedPickArtwork } from "./scene-art";
import { prepareCrewMedia, shouldPrepareCrewMedia } from "./crew/pre-render";
import { QuotaExhaustedError } from "@/lib/ai";
import { outOfBudget, sceneArtifactPaths, sceneFingerprint, writeSceneResult } from "./history-scene-store";
import { HistoryScenesPendingError } from "./history-render";

// Mặc định giữ artifact để kiểm tra sau khi dựng. Ca dọn cache tự bật GITHUB_ACTIONS.
beforeEach(() => vi.stubEnv("GITHUB_ACTIONS", undefined));
afterEach(() => vi.unstubAllEnvs());

vi.mock("./crew/pre-render", async (load) => ({
  ...await load<typeof import("./crew/pre-render")>(),
  shouldPrepareCrewMedia: vi.fn(async () => false),
  prepareCrewMedia: vi.fn(),
}));

// `outOfBudget` giả để test "hết ngân sách" không phải chờ thật (env chỉ cấu hình [30,300] phút — I2 review
// round 1 — quá dài để test chờ thật được); các test khác không đụng tới nó thì giữ hành vi THẬT (uỷ quyền).
const realOutOfBudget = vi.hoisted(() => ({ fn: undefined as unknown as typeof import("./history-scene-store").outOfBudget }));
vi.mock("./history-scene-store", async (load) => {
  const actual = await load<typeof import("./history-scene-store")>();
  realOutOfBudget.fn = actual.outOfBudget;
  return { ...actual, outOfBudget: vi.fn(actual.outOfBudget) };
});

// Cảnh "đạo diễn" trả về cho mọi test buildHistoryVideo — tránh phải mô phỏng đúng schema DirectedScene/Cue
// của scenesToShots thật; chỉ cần Shot hợp lệ để pickSceneRenderer + vai director/image-artist chạy được.
const { FAKE_SHOTS } = vi.hoisted(() => ({
  FAKE_SHOTS: [
    { kind: "art", from: 0, to: 0, start: 0, end: 5, camera: "hold", sfx: [], artQuery: "Tây Sơn" },
    { kind: "map", from: 1, to: 1, start: 5, end: 10, camera: "hold", sfx: [], places: [] },
  ] as Shot[],
}));

// Dàn dựng buildHistoryVideo cần nhiều module I/O thật (DB, ffmpeg, Commons, Kaggle) — giả hết để test chỉ còn lại
// đúng phần crew_jobs (vai nào start/done khi nào), không chạy ffmpeg/DB thật.
const historyDb = vi.hoisted(() => ({
  priorAssetId: 11 as number | null, canonicalUpdateWon: true,
}));
vi.mock("@/db", () => ({ db: () => ({
  select: () => ({ from: () => ({ where: async () => [{ assets: { "long.mp4": historyDb.priorAssetId } }] }) }),
  update: () => ({ set: () => ({ where: () => ({ returning: async () => historyDb.canonicalUpdateWon ? [{ id: 7 }] : [] }) }) }),
}) }));
vi.mock("./release", async (load) => ({
  ...await load<typeof import("./release")>(),
  ensureRelease: vi.fn(async () => 1),
  uploadAsset: vi.fn(async () => 33),
  fitForRelease: vi.fn(async (file: string) => file),
}));
vi.mock("./ffmpeg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ffmpeg")>()),
  ffmpeg: vi.fn(async (args: string[]) => {
    const out = args.at(-1);
    if (typeof out === "string") await writeFile(out, "x");
  }),
  duration: vi.fn(async () => 100),
  ffmpegLog: vi.fn(async () => ""),
}));
vi.mock("./tts-narrators", () => ({ loadNarrators: vi.fn(async () => ({})) }));
// `realRenderers` (AC-1 HISTORY-FEWER-IMAGES) gọi Commons/Codex thật qua `pickArtwork`/`drawImage` — giả cả
// hai để test cache theo nội dung tranh (`findArtCached`/`drawArtCached`) không cần mạng/AI thật.
vi.mock("./scene-art", async (load) => ({
  ...await load<typeof import("./scene-art")>(),
  pickArtwork: vi.fn(async () => [] as ArtImage[]),
}));
vi.mock("./images", () => ({ drawImage: vi.fn(async (_prompt: string, file: string) => { await writeFile(file, "x"); return "grok-2-image"; }) }));
// Vòng sửa QC (Task 11, `pipeline/crew/revision.ts`) đã có test riêng (`pipeline/crew/revision.test.ts`) —
// ở đây chỉ cần giả định luôn `publish` để các test crew_jobs (archivist/image-artist/post-supervisor...)
// không phụ thuộc hành vi QC máy/AI thật (không có ffmpeg/Gemini thật trong môi trường test).
vi.mock("./crew/revision", async (load) => ({
  ...await load<typeof import("./crew/revision")>(),
  runQcAndRevise: vi.fn(async ({ file }: { file: string }) => ({ file, machinePass: true, decision: "publish", score: 95, byCriterion: {}, aiCoverage: 1, rounds: 0, issues: [], machineProblems: [] })),
}));
vi.mock("@/lib/notify", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/story/geocode", () => ({ geocodeAll: vi.fn(async () => new Map()) }));
vi.mock("./history-coldopen", () => ({
  renderColdOpen: vi.fn(async ({ out }: { out: string }) => writeFile(out, "x")),
}));
// Giữ `joinWithTransitions`/`musicPlanFromEdl`/`planTransitions`/`sfxEventsFromEdl` THẬT (chạy trên EDL mặc định,
// an toàn vì `ffmpeg`/`duration` đã giả ở trên) — chỉ `coldOpenFromEdl` giả về rỗng để `measured` (giả cố định 100)
// khớp đúng độ dài giọng đọc như hành vi test trước khi có EDL (không phải assert lại toán cold open ở đây).
vi.mock("./history-transitions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./history-transitions")>()),
  coldOpenFromEdl: vi.fn(() => []),
  runHistoryFilmEditor: vi.fn((await importOriginal<typeof import("./history-transitions")>()).runHistoryFilmEditor),
}));
vi.mock("./crew/film-editor", async (load) => ({
  ...await load<typeof import("./crew/film-editor")>(),
  prepareRenderEdit: async ({ shots, channel }: import("./crew/film-editor").RunFilmEditorInput) => {
    const { defaultEdl } = await import("@/lib/crew/edl");
    return { edl: defaultEdl(shots, channel), fixes: [], model: "test-editor", aiWindows: 1 };
  },
}));
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  textProvider: () => ({ lastModel: "claude-opus-4" }),
}));
vi.mock("@/lib/story/storyboard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/story/storyboard")>()),
  directorRequest: vi.fn(async () => ({ system: "", prompt: "" })),
  generateStoryboard: vi.fn(async () => []),
  scenesToShots: vi.fn(() => FAKE_SHOTS),
}));
vi.mock("./render", () => ({
  isEngineUnavailable: () => false,
  narrate: vi.fn(async () => ({ audio: "voice.wav", cues: [{ text: "Câu kịch bản.", start: 0, end: 1 }], seconds: 100 })),
  narratorEngines: () => [{ name: "VieNeu", prefix: "vieneu-", narrator: "duc-tri", voices: {}, maxChars: 1000, natural: true }],
  prefetchNarration: vi.fn(() => null),
}));

const shot = (o: Partial<Shot> & { kind: Shot["kind"] }): Shot => ({ from: 0, to: 1, start: 0, end: 5, camera: "hold", sfx: [], ...o });
const art = (o: Partial<ArtImage> = {}): ArtImage => ({ file: "a.jpg", title: "File:A.jpg", url: "u", license: "Public domain", artist: "X", synthetic: false, ...o });

function renderers(over: Partial<SceneRenderers> = {}): SceneRenderers {
  return {
    terrain: vi.fn(async () => true),
    map: vi.fn(async () => {}),
    card: vi.fn(async () => {}),
    art: vi.fn(async () => {}),
    findArt: vi.fn(async () => [art()]),
    drawArt: vi.fn(async () => art({ synthetic: true })),
    ...over,
  };
}

describe("chọn cách dựng từng cảnh (lùi cấp khi thiếu dữ liệu)", () => {
  const places = new Map([["Tam Điệp, Ninh Bình", { lat: 20, lon: 105 }], ["Thăng Long, Hà Nội", { lat: 21, lon: 106 }]]);

  it("cảnh 3D hỏng → trả về sản xuất với mốc cảnh", async () => {
    const r = renderers({ terrain: vi.fn(async () => false) });
    await expect(pickSceneRenderer({ shot: shot({ kind: "terrain", places: [...places.keys()] }), places, dir: "d", out: "o.mp4", renderers: r })).rejects.toThrow(/3D.*Tam Điệp/);
    expect(r.map).not.toHaveBeenCalled();
  });

  it("cảnh bản đồ nhưng không tra được địa danh nào (Nominatim tra xong, thật không có) → dựng thẻ chữ, KHÔNG transient", async () => {
    const r = renderers();
    const used = await pickSceneRenderer({ shot: shot({ kind: "map", places: ["Chỗ lạ"] }), places: new Map(), dir: "d", out: "o.mp4", renderers: r });
    expect(r.card).toHaveBeenCalled();
    expect(r.map).not.toHaveBeenCalled();
    expect(used.transientFailure).toBe(false);
  });

  it("C1 review round 2: cảnh bản đồ thiếu địa danh vì Nominatim lỗi mạng TẠM THỜI → thẻ chữ nhưng transientFailure=true (không cất vĩnh viễn)", async () => {
    const r = renderers();
    const used = await pickSceneRenderer({
      shot: shot({ kind: "map", places: ["Chỗ lỗi mạng"] }), places: new Map(), transientPlaces: new Set(["Chỗ lỗi mạng"]), dir: "d", out: "o.mp4", renderers: r,
    });
    expect(r.card).toHaveBeenCalled();
    expect(used.transientFailure).toBe(true);
  });

  it("cảnh tranh nhưng Commons không có tranh hợp → cho AI vẽ, ảnh đánh dấu là minh hoạ", async () => {
    const r = renderers({ findArt: vi.fn(async () => []) });
    const used = await pickSceneRenderer({ shot: shot({ kind: "art", artQuery: "Tây Sơn" }), places, dir: "d", out: "o.mp4", renderers: r });
    expect(r.drawArt).toHaveBeenCalled();
    expect(used.images[0]?.synthetic).toBe(true);
  });

  it("AI vẽ cũng hỏng → lùi về thẻ chữ, KHÔNG ném lỗi giết cả job", async () => {
    const r = renderers({
      findArt: vi.fn(async () => []),
      drawArt: vi.fn(async () => {
        throw new Error("codex (gói) lỗi: prompt chỉ có dấu chấm");
      }),
    });
    const used = await pickSceneRenderer({ shot: shot({ kind: "art", artQuery: "Tây Sơn" }), places, dir: "d", out: "o.mp4", renderers: r });
    expect(used.kind).toBe("card");
    expect(r.card).toHaveBeenCalled();
  });

  it("cảnh tranh đạo diễn bỏ trống cả artQuery lẫn artPrompt → thẻ chữ, không phí lượt tìm/vẽ", async () => {
    const r = renderers();
    const used = await pickSceneRenderer({ shot: shot({ kind: "art" }), places, dir: "d", out: "o.mp4", renderers: r });
    expect(used.kind).toBe("card");
    expect(r.findArt).not.toHaveBeenCalled();
    expect(r.drawArt).not.toHaveBeenCalled();
  });

  it("review round 3: tìm tranh trên Commons lỗi mạng → vẫn thử AI vẽ (không hồi quy về thẻ chữ ngay), ảnh dùng được nhưng transientFailure=true (KHÔNG cất vĩnh viễn, lượt sau thử lại Commons)", async () => {
    const r = renderers({ findArt: vi.fn(async () => { throw new Error("Commons 503"); }) });
    const used = await pickSceneRenderer({ shot: shot({ kind: "art", artPrompt: "chân dung Quang Trung" }), places, dir: "d", out: "o.mp4", renderers: r });
    expect(r.drawArt).toHaveBeenCalled();
    expect(used.kind).toBe("art");
    expect(used.images[0]?.synthetic).toBe(true);
    expect(used.transientFailure).toBe(true);
  });

  it("review round 3: Commons lỗi mạng VÀ AI vẽ cũng hỏng → lùi về thẻ chữ, transientFailure=true", async () => {
    const r = renderers({
      findArt: vi.fn(async () => { throw new Error("Commons 503"); }),
      drawArt: vi.fn(async () => { throw new Error("hết lượt vẽ"); }),
    });
    const used = await pickSceneRenderer({ shot: shot({ kind: "art", artPrompt: "chân dung Quang Trung" }), places, dir: "d", out: "o.mp4", renderers: r });
    expect(used.kind).toBe("card");
    expect(used.transientFailure).toBe(true);
  });

  it("cảnh tranh có tranh thật → dùng tranh, không gọi AI vẽ", async () => {
    const r = renderers();
    const used = await pickSceneRenderer({ shot: shot({ kind: "art", artQuery: "Tây Sơn" }), places, dir: "d", out: "o.mp4", renderers: r });
    expect(r.drawArt).not.toHaveBeenCalled();
    expect(used.images[0]?.synthetic).toBe(false);
  });
});

describe("AC-1 (HISTORY-FEWER-IMAGES): realRenderers dùng chung ảnh theo nội dung tranh, không theo cảnh", () => {
  const setup = async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-art-cache-"));
    const { recorder } = fakeRecorder();
    const ctx: CrewJobCtx = { videoId: 1, chapterId: 1, seriesId: 1, runUrl: undefined };
    const renderersUnderTest = realRenderers({ videoId: 1, era: "1789", side: "Tây Sơn", setting: "Quang Trung", topicTerms: ["Quang Trung"], dir, log: () => {} }, recorder, ctx);
    return { dir, renderersUnderTest };
  };

  it("hai cảnh (kể cả chạy song song) cùng artQuery+artPrompt → drawArt chỉ gọi AI vẽ MỘT lần, dùng chung file ảnh", async () => {
    vi.mocked(mockedDrawImage).mockClear();
    const { renderersUnderTest } = await setup();
    const a = shot({ kind: "art", artQuery: "voi chiến", artPrompt: "elephant charging the enemy line" });
    const b = shot({ kind: "art", artQuery: "voi chiến", artPrompt: "elephant charging the enemy line" });
    const [imageA, imageB] = await Promise.all([renderersUnderTest.drawArt({ shot: a, dir: "scene-000" }), renderersUnderTest.drawArt({ shot: b, dir: "scene-003" })]);
    expect(imageA.file).toBe(imageB.file);
    expect(mockedDrawImage).toHaveBeenCalledTimes(1);
  });

  it("hai cảnh nội dung tranh KHÁC nhau → vẽ riêng, ra hai file khác nhau", async () => {
    vi.mocked(mockedDrawImage).mockClear();
    const { renderersUnderTest } = await setup();
    const a = shot({ kind: "art", artQuery: "voi chiến", artPrompt: "elephant charging" });
    const b = shot({ kind: "art", artQuery: "thuyền rồng", artPrompt: "dragon boat crossing the river" });
    const [imageA, imageB] = await Promise.all([renderersUnderTest.drawArt({ shot: a, dir: "scene-000" }), renderersUnderTest.drawArt({ shot: b, dir: "scene-001" })]);
    expect(imageA.file).not.toBe(imageB.file);
    expect(mockedDrawImage).toHaveBeenCalledTimes(2);
  });

  it("các phần do splitLong chia từ một cảnh tranh dài (cùng artQuery+artPrompt, khác mốc giây) → findArt chỉ tìm Commons MỘT lần", async () => {
    vi.mocked(mockedPickArtwork).mockClear();
    const { renderersUnderTest } = await setup();
    // 4 phần của CÙNG một cảnh dài 20s bị `splitLong` (storyboard.ts) chia mỗi phần 5s — giống thật: cùng
    // artQuery/artPrompt (nội dung tranh không đổi), chỉ khác start/end.
    const parts = Array.from({ length: 4 }, (_, i) => shot({ kind: "art", start: i * 5, end: i * 5 + 5, artQuery: "voi chiến", artPrompt: "elephant charging" }));
    await Promise.all(parts.map((part, i) => renderersUnderTest.findArt({ shot: part, dir: `scene-${i}` })));
    expect(mockedPickArtwork).toHaveBeenCalledTimes(1);
  });

  it("review vòng 1 C3: lượt dựng khác process (realRenderers mới, cùng dir video) → đọc sidecar trên đĩa, KHÔNG vẽ lại, KHÔNG đè file ảnh cũ mà cảnh lượt trước đang dùng", async () => {
    vi.mocked(mockedDrawImage).mockClear();
    const { dir } = await setup();
    const a = shot({ kind: "art", artQuery: "voi chiến", artPrompt: "elephant charging" });

    // Lượt 1 (process 1): vẽ thật, cất sidecar.
    const { recorder: recorder1 } = fakeRecorder();
    const renderers1 = realRenderers({ videoId: 1, era: "1789", side: "Tây Sơn", setting: "Quang Trung", topicTerms: ["Quang Trung"], dir, log: () => {} }, recorder1, { videoId: 1, chapterId: 1, seriesId: 1, runUrl: undefined });
    const imageRound1 = await renderers1.drawArt({ shot: a, dir: "scene-000" });
    expect(mockedDrawImage).toHaveBeenCalledTimes(1);

    // Lượt 2 (process MỚI — realRenderers mới, memo trong process cũ không còn): cùng khoá, cùng dir video.
    const { recorder: recorder2 } = fakeRecorder();
    const renderers2 = realRenderers({ videoId: 1, era: "1789", side: "Tây Sơn", setting: "Quang Trung", topicTerms: ["Quang Trung"], dir, log: () => {} }, recorder2, { videoId: 1, chapterId: 1, seriesId: 1, runUrl: undefined });
    const imageRound2 = await renderers2.drawArt({ shot: a, dir: "scene-004" });

    expect(imageRound2).toEqual(imageRound1);
    expect(mockedDrawImage).toHaveBeenCalledTimes(1); // KHÔNG vẽ lại — đọc sidecar, không đè file ảnh cũ
  });

  it("review vòng 2 (major): Commons lỗi tạm thời (findArt ném) rồi AI vẽ thay (drawArt ghi sidecar riêng) → lượt SAU cùng khoá, process MỚI, findArt vẫn GỌI LẠI pickArtwork (không đọc nhầm ảnh AI) và cảnh vẫn transientFailure=true", async () => {
    vi.mocked(mockedPickArtwork).mockClear();
    vi.mocked(mockedDrawImage).mockClear();
    const { dir } = await setup();
    const sceneDir1 = path.join(dir, "scene-000");
    await mkdir(sceneDir1, { recursive: true });
    const a = shot({ kind: "art", artQuery: "voi chiến", artPrompt: "elephant charging" });
    const places = new Map<string, { lat: number; lon: number }>();

    // Cảnh 1 (lượt 1): Commons lỗi tạm thời (503) → findArt ném, KHÔNG ghi sidecar "found"; AI vẽ thay, ghi sidecar "drawn".
    vi.mocked(mockedPickArtwork).mockRejectedValueOnce(new Error("Commons 503"));
    const { recorder: recorder1 } = fakeRecorder();
    const renderers1 = realRenderers({ videoId: 1, era: "1789", side: "Tây Sơn", setting: "Quang Trung", topicTerms: ["Quang Trung"], dir, log: () => {} }, recorder1, { videoId: 1, chapterId: 1, seriesId: 1, runUrl: undefined });
    const used1 = await pickSceneRenderer({ shot: a, places, dir: sceneDir1, out: path.join(sceneDir1, "scene.mp4"), renderers: renderers1 });
    expect(used1.transientFailure).toBe(true); // Commons lỗi tạm thời → cảnh KHÔNG được cất vĩnh viễn (artFor, history-scene.ts)
    expect(mockedDrawImage).toHaveBeenCalledTimes(1);

    // Cảnh 2 (lượt SAU, process MỚI — realRenderers mới, cùng dir video, cùng khoá): Commons vẫn lỗi tạm thời.
    // Trước sửa (sidecar chung): findArt sẽ đọc TRÚNG ảnh AI cảnh 1 vừa ghi, trả về như Commons đã tìm được,
    // KHÔNG ném → transientFailure sai thành false, scene.json cất vĩnh viễn ảnh AI, Commons không bao giờ thử lại.
    vi.mocked(mockedPickArtwork).mockClear();
    vi.mocked(mockedPickArtwork).mockRejectedValueOnce(new Error("Commons 503"));
    const sceneDir2 = path.join(dir, "scene-001");
    await mkdir(sceneDir2, { recursive: true });
    const { recorder: recorder2 } = fakeRecorder();
    const renderers2 = realRenderers({ videoId: 1, era: "1789", side: "Tây Sơn", setting: "Quang Trung", topicTerms: ["Quang Trung"], dir, log: () => {} }, recorder2, { videoId: 1, chapterId: 1, seriesId: 1, runUrl: undefined });
    const used2 = await pickSceneRenderer({ shot: a, places, dir: sceneDir2, out: path.join(sceneDir2, "scene.mp4"), renderers: renderers2 });

    expect(mockedPickArtwork).toHaveBeenCalledTimes(1); // findArt THẬT SỰ được gọi lại, không đọc nhầm sidecar "drawn"
    expect(used2.transientFailure).toBe(true); // cờ transient vẫn đúng — Commons vẫn chưa được tra thành công
    expect(used2.images[0]?.file).toBe(used1.images[0]?.file); // vẫn dùng chung ảnh AI (AC-1), không vẽ lại lần 2
    expect(mockedDrawImage).toHaveBeenCalledTimes(1);
  });
});

describe("kiểm tra video trước khi đăng", () => {
  const ok = { seconds: 100, measured: 100.5, blackLog: "", shots: [shot({ kind: "map" })], images: [art()] };

  it("mọi thứ đạt → không có lỗi nào", async () => {
    expect(await historyQc(ok)).toEqual([]);
  });

  it("video lệch độ dài giọng đọc quá 2 giây → báo lỗi", async () => {
    expect((await historyQc({ ...ok, measured: 104 })).join(" ")).toMatch(/độ dài/i);
  });

  it("có khoảng đen → báo lỗi", async () => {
    expect((await historyQc({ ...ok, blackLog: "[blackdetect] black_start:12.5 black_end:14" })).join(" ")).toMatch(/đen/i);
  });

  it("ảnh tư liệu thiếu ghi công → báo lỗi", async () => {
    expect((await historyQc({ ...ok, images: [art({ license: "" })] })).join(" ")).toMatch(/ghi công|giấy phép/i);
  });
});

describe("thẻ chữ lùi cấp luôn có chữ (video #10094: thẻ đỏ trống)", () => {
  it("tranh hỏng, đạo diễn không viết title → thẻ lấy lời đọc làm tiêu đề, cắt ở ranh giới từ", async () => {
    const r = renderers({ findArt: vi.fn(async () => []), drawArt: vi.fn(async () => { throw new Error("hết lượt"); }) });
    await pickSceneRenderer({
      shot: shot({ kind: "art", artQuery: "Tây Sơn", narration: "Họ bị đói khát đến bảy ngày đêm mới tới được ải Nam Quan." }),
      places: new Map(), dir: "d", out: "o.mp4", renderers: r,
    });
    const card = (r.card as ReturnType<typeof vi.fn>).mock.calls[0][0].shot as Shot;
    expect(card.title && card.title.length).toBeGreaterThan(0);
    expect(card.title!.length).toBeLessThanOrEqual(42);
    expect("Họ bị đói khát đến bảy ngày đêm mới tới được ải Nam Quan.").toContain(card.title!);
  });

  it("bản đồ thiếu toạ độ → thẻ lấy tên địa danh đầu tuyến", () => {
    expect(cardShotFor(shot({ kind: "map", places: ["Cao Bằng, Việt Nam", "Long Châu, Trung Quốc"] })).title).toBe("Cao Bằng");
  });

  it("đã có title thì giữ nguyên; không có chữ nào thì không bịa", () => {
    const own = shot({ kind: "card", title: "1789" });
    expect(cardShotFor(own)).toBe(own);
    const none = shot({ kind: "art" });
    expect(cardShotFor(none)).toBe(none);
  });
});

/** Tay cầm `CrewRecorder` giả: ghi lại role/ctx đã `start` và trả tay cầm có done/returned/fail/skip là spy, để test không cần DB. */
function fakeRecorder() {
  const started: { role: string; ctx: CrewJobCtx }[] = [];
  const handles = new Map<string, { done: ReturnType<typeof vi.fn>; returned: ReturnType<typeof vi.fn>; fail: ReturnType<typeof vi.fn>; skip: ReturnType<typeof vi.fn> }>();
  const recorder = {
    start: vi.fn(async (role: string, ctx: CrewJobCtx) => {
      started.push({ role, ctx });
      const handle = { recordedId: started.length, done: vi.fn(async () => {}), returned: vi.fn(async () => {}), fail: vi.fn(async () => {}), skip: vi.fn(async () => {}) };
      handles.set(role, handle);
      return handle;
    }),
  } as unknown as CrewRecorder;
  return { recorder, started, handleOf: (role: string) => handles.get(role) };
}

/** Chương lịch sử đã soát đạt + có hồ sơ tư liệu — đủ trường `buildHistoryVideo` đọc tới (title/outline/content/dossier). */
const historyChapter = { id: 1, seriesId: 2, number: 1, title: "Quang Trung Đại Phá Quân Thanh", outline: "Góc kể giật gân\nWikipedia: Quang Trung", content: "Nội dung kịch bản lịch sử.", summary: "", status: "approved", dossier: { topic: "Quang Trung", sources: [{ kind: "wikipedia" as const, lang: "vi" as const, title: "Quang Trung", url: "https://vi.wikipedia.org/wiki/Quang_Trung", text: "Quang Trung là..." }], fetchedAt: new Date().toISOString() }, factIssues: null, createdAt: new Date(), updatedAt: new Date() } as unknown as Parameters<typeof buildHistoryVideo>[0]["chapter"];

const fakeArt = (over: Partial<ArtImage> = {}): ArtImage => ({ file: "a.jpg", title: "File:A.jpg", url: "u", license: "CC BY-SA", artist: "X", synthetic: false, ...over });

describe("buildHistoryVideo ghi crew_jobs (spec §6) — song song Tracker cũ, không đổi hành vi dựng", () => {
  it("vai voice/director/archivist/image-artist/post-supervisor start rồi done đúng tóm tắt", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-crew-"));
    const track = new Tracker(1);
    const { recorder, started, handleOf } = fakeRecorder();
    const r: SceneRenderers = {
      terrain: vi.fn(async () => true),
      map: vi.fn(async () => {}),
      card: vi.fn(async () => {}),
      art: vi.fn(async () => {}),
      // Commons không có tranh hợp → AI vẽ (image-artist); cảnh bản đồ không có địa danh → lùi thẻ chữ (không chạm archivist/image-artist).
      findArt: vi.fn(async () => []),
      drawArt: vi.fn(async () => fakeArt({ synthetic: true, model: "grok-2-image" })),
    };

    const setProgress = vi.spyOn(track, "set");
    const logSpy = vi.spyOn(console, "log");
    vi.stubEnv("GITHUB_SERVER_URL", "https://github.com");
    vi.stubEnv("GITHUB_REPOSITORY", "example/studio");
    vi.stubEnv("GITHUB_RUN_ID", "123");
    try {
      await buildHistoryVideo({ videoId: 1, chapter: historyChapter, dir, track, recorder, renderers: r });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(setProgress).toHaveBeenCalledWith({ sceneMatrix: { runUrl: "https://github.com/example/studio/actions/runs/123", directorJobId: 1 } });
    // AC-4 HISTORY-FEWER-IMAGES: log ⏱ in thêm số ảnh tranh DUY NHẤT (1 cảnh "art" trong FAKE_SHOTS, 1 ảnh AI vẽ).
    expect(logSpy.mock.calls.flat().join("\n")).toMatch(/tranh duy nhất: 1/);
    logSpy.mockRestore();

    expect(started.map((s) => s.role)).toEqual(expect.arrayContaining(["director", "voice", "archivist", "image-artist", "post-supervisor"]));
    expect(started.every((s) => s.ctx.videoId === 1 && s.ctx.chapterId === historyChapter.id)).toBe(true);

    expect(handleOf("voice")!.done).toHaveBeenCalledWith(expect.objectContaining({ summary: expect.stringContaining("100 giây") }));
    expect(handleOf("director")!.done).toHaveBeenCalledWith(expect.objectContaining({ summary: expect.stringContaining("2 cảnh"), model: "claude-opus-4" }));
    expect(handleOf("image-artist")!.done).toHaveBeenCalledWith(expect.objectContaining({ summary: expect.stringContaining("Vẽ 1 tranh (grok-2-image 1)") }));
    expect(handleOf("archivist")!.done).toHaveBeenCalledWith(expect.objectContaining({ summary: expect.stringContaining("0 tranh Commons") }));
    expect(handleOf("post-supervisor")!.done).toHaveBeenCalled();
  }, 20_000);

  it("review vòng 1 minor-a: hai cảnh 'art' dùng CHUNG một file ảnh (cache AC-1) → image-artist đếm ĐÚNG 1 tranh, không thổi phồng theo số cảnh", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-crew-dedupe-"));
    const track = new Tracker(9);
    const { recorder, handleOf } = fakeRecorder();
    const sharedArt = fakeArt({ synthetic: true, model: "grok-2-image" });
    const twoArtScenes: Shot[] = [
      { kind: "art", from: 0, to: 0, start: 0, end: 5, camera: "hold", sfx: [], artQuery: "Tây Sơn" },
      { kind: "art", from: 1, to: 1, start: 5, end: 10, camera: "hold", sfx: [], artQuery: "Tây Sơn" },
    ];
    vi.mocked(scenesToShots).mockReturnValueOnce(twoArtScenes);
    const r: SceneRenderers = {
      terrain: vi.fn(async () => true),
      map: vi.fn(async () => {}),
      card: vi.fn(async () => {}),
      art: vi.fn(async () => {}),
      findArt: vi.fn(async () => []),
      // Hai cảnh cùng artQuery → thực tế `realRenderers` dùng chung 1 file (AC-1); giả lập đúng kết quả đó
      // bằng renderers override (test này không cần ffmpeg/Commons/Codex thật của realRenderers).
      drawArt: vi.fn(async () => sharedArt),
    };
    const logSpy = vi.spyOn(console, "log");
    await buildHistoryVideo({ videoId: 9, chapter: historyChapter, dir, track, recorder, renderers: r });
    expect(handleOf("image-artist")!.done).toHaveBeenCalledWith(expect.objectContaining({ summary: expect.stringContaining("Vẽ 1 tranh (grok-2-image 1)") }));
    expect(logSpy.mock.calls.flat().join("\n")).toMatch(/tranh duy nhất: 1/);
    logSpy.mockRestore();
  }, 20_000);

  it("lỗi khi dựng cảnh (renderer hỏng) → job vai đang chạy (archivist, image-artist) ghi fail, lỗi vẫn ném lên trên", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-crew-fail-"));
    const track = new Tracker(2);
    const { recorder, handleOf } = fakeRecorder();
    const boom = new Error("ffmpeg dựng thẻ chữ hỏng");
    const r: SceneRenderers = {
      terrain: vi.fn(async () => true),
      map: vi.fn(async () => {}),
      card: vi.fn(async () => {
        throw boom;
      }),
      art: vi.fn(async () => {}),
      findArt: vi.fn(async () => []),
      drawArt: vi.fn(async () => fakeArt({ synthetic: true, model: "grok-2-image" })),
    };

    await expect(buildHistoryVideo({ videoId: 2, chapter: historyChapter, dir, track, recorder, renderers: r })).rejects.toThrow(boom);

    expect(handleOf("archivist")!.fail).toHaveBeenCalledWith(boom);
    expect(handleOf("image-artist")!.fail).toHaveBeenCalledWith(boom);
    expect(handleOf("post-supervisor")).toBeUndefined();
  }, 20_000);

  it("giọng đọc hỏng → job director (đang chạy song song) cũng ghi fail, không kẹt 'running' mãi", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-crew-voice-fail-"));
    const track = new Tracker(3);
    const { recorder, handleOf } = fakeRecorder();
    const boom = new Error("VieNeu hết giờ Kaggle");
    vi.mocked(mockedNarrate).mockRejectedValueOnce(boom);

    await expect(buildHistoryVideo({ videoId: 3, chapter: historyChapter, dir, track, recorder, renderers: renderers() })).rejects.toThrow(boom);

    expect(handleOf("voice")!.fail).toHaveBeenCalledWith(boom);
    expect(handleOf("director")!.fail).toHaveBeenCalledWith(boom);
    expect(handleOf("director")!.done).not.toHaveBeenCalled();
    // Không có job nào khác được mở (archivist/image-artist/post-supervisor chạy SAU bước giọng đọc).
    expect(handleOf("archivist")).toBeUndefined();
  }, 20_000);

  it("vòng sửa QC quyết định 'held' → không cất bản ready, ném HistoryQcError kèm điểm/lỗi, báo Telegram", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-crew-held-"));
    const track = new Tracker(4);
    const { recorder } = fakeRecorder();
    const heldIssue = { at: 1, until: 2, criterion: "visualMatch" as const, severity: "major" as const, note: "tranh sai trang phục", suggestion: "vẽ lại" };
    vi.mocked(mockedRunQcAndRevise).mockResolvedValueOnce({
      file: path.join(dir, "long.mp4"), machinePass: false, decision: "held", score: 55, byCriterion: {} as never, aiCoverage: 1, rounds: 2, issues: [heldIssue], machineProblems: [],
    });
    vi.mocked(mockedNotify).mockClear();

    await expect(buildHistoryVideo({ videoId: 4, chapter: historyChapter, dir, track, recorder, renderers: renderers() })).rejects.toThrow(/held[\s\S]*55[\s\S]*visualMatch/);

    expect(mockedNotify).toHaveBeenCalledWith(expect.stringContaining("held"));
    expect(mockedNotify).toHaveBeenCalledWith(expect.stringContaining("55"));
  }, 20_000);
});

describe("WhisperX", () => {
  const voice = "vieneu-duc-tri";
  const text = historyChapter.content;
  const narration = { audio: "voice.wav", cues: [{ text: "Câu kịch bản.", start: 0, end: 1 }], seconds: 100 };
  const cues = [{ start: 2, end: 4, text: "câu kịch bản căn lại" }];

  async function writeAlignment(dir: string, fingerprintVoice = voice) {
    const chunks = chunksOf({ dir, voice, text });
    await writeFile(path.join(dir, "align.json"), JSON.stringify({
      voice: fingerprintVoice,
      textsHash: alignTextsHash(chunks.map((chunk) => chunk.text)),
      chunks: chunks.length,
      cues,
    }));
  }

  afterEach(() => vi.unstubAllEnvs());

  it("giữ mốc silencedetect khi cờ chưa bật, kể cả có align.json", async () => {
    vi.stubEnv("WHISPER_ALIGN", "");
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-align-"));
    await writeAlignment(dir);
    expect(await withAlignedCues({ narration, dir, voice, text, tempo: 1 })).toBe(narration);
  });

  it("giữ mốc cũ khi align.json thuộc giọng khác", async () => {
    vi.stubEnv("WHISPER_ALIGN", "1");
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-align-"));
    await writeAlignment(dir, "vieneu-khac");
    expect(await withAlignedCues({ narration, dir, voice, text, tempo: 1 })).toBe(narration);
  });

  it("dùng mốc WhisperX ở tốc độ gốc cho giọng kể chuyện đời", async () => {
    vi.stubEnv("WHISPER_ALIGN", "1");
    const dir = await mkdtemp(path.join(os.tmpdir(), "life-align-"));
    await writeAlignment(dir);
    expect((await withAlignedCues({ narration, dir, voice, text, tempo: 1 })).cues).toEqual(cues);
  });

  it("chuyển mốc WhisperX sang tốc độ đọc trước khi dựng và QC lịch sử", async () => {
    vi.stubEnv("WHISPER_ALIGN", "1");
    vi.mocked(prefetchNarration).mockReturnValueOnce({
      join: async () => ({ downloaded: 1, requested: 1, gpuSeconds: 1, reason: null, alignmentDownloaded: true }),
    });
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-crew-aligned-"));
    await writeAlignment(dir);
    const { recorder } = fakeRecorder();
    vi.mocked(mockedRunQcAndRevise).mockClear();

    await buildHistoryVideo({ videoId: 5, chapter: historyChapter, dir, track: new Tracker(5), recorder, renderers: renderers() });

    const call = vi.mocked(mockedRunQcAndRevise).mock.calls.at(0)?.[0] as { cues: unknown };
    expect(call.cues).toEqual([{ start: 2 / HISTORY_TEMPO, end: 4 / HISTORY_TEMPO, text: cues[0].text }]);
  }, 20_000);

  it("C2-mới (review round 2): lượt resume — mọi đoạn TTS đã cache (Kaggle skip, alignmentDownloaded=false của LƯỢT NÀY) nhưng align.json của lượt trước vẫn còn → vẫn dùng mốc WhisperX, KHÔNG quay về silencedetect", async () => {
    vi.stubEnv("WHISPER_ALIGN", "1");
    // Lượt resume: startKaggleTts không đẩy kernel mới (mọi đoạn đã cache) → outcome KHÔNG có alignmentDownloaded.
    vi.mocked(prefetchNarration).mockReturnValueOnce({
      join: async () => ({ downloaded: 0, requested: 0, gpuSeconds: 0, reason: null }),
    });
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-crew-resume-aligned-"));
    await writeAlignment(dir); // align.json từ LƯỢT TRƯỚC vẫn còn nguyên trong .render
    const { recorder } = fakeRecorder();
    vi.mocked(mockedRunQcAndRevise).mockClear();

    await buildHistoryVideo({ videoId: 17, chapter: historyChapter, dir, track: new Tracker(17), recorder, renderers: renderers() });

    const call = vi.mocked(mockedRunQcAndRevise).mock.calls.at(0)?.[0] as { cues: unknown };
    expect(call.cues).toEqual([{ start: 2 / HISTORY_TEMPO, end: 4 / HISTORY_TEMPO, text: cues[0].text }]);
  }, 20_000);
});

it("Colorist dùng lại ảnh tư liệu và ghi công của chính cảnh đã xem", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "history-grade-"));
  const original = art({ title: "File:Original.jpg" });
  const alternate = art({ title: "File:Alternate.jpg" });
  const findArt = vi.fn().mockResolvedValueOnce([original]).mockResolvedValue([alternate]);
  const render = renderers({ findArt });
  vi.mocked(shouldPrepareCrewMedia).mockResolvedValueOnce(true);
  vi.mocked(prepareCrewMedia).mockImplementationOnce(async ({ edl }) => ({
    edl: { ...edl, shots: edl.shots.map((shot, index) => index === 0 ? { ...shot, grade: "night" } : shot) },
    clips: new Map(),
  }));
  const { recorder } = fakeRecorder();
  const result = await buildHistoryVideo({ videoId: 6, chapter: historyChapter, dir, track: new Tracker(6), recorder, renderers: render });
  expect(findArt).toHaveBeenCalledTimes(1);
  expect(render.art).toHaveBeenLastCalledWith(expect.objectContaining({ art: original, grade: "night" }));
  expect(result.images).toEqual([original]);
});

it("rebuilds under an immutable asset name and preserves the previous release", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "history-rebuild-"));
  const { recorder } = fakeRecorder();
  await buildHistoryVideo({
    videoId: 7, chapter: historyChapter, dir, track: new Tracker(7), recorder, renderers: renderers(),
  });
  expect(ensureRelease).toHaveBeenCalledWith(7, false);
  expect(uploadAsset).toHaveBeenCalledWith(7, 1, expect.any(String), expect.stringMatching(/^owner-revision-[0-9a-f-]+\.mp4$/));
});

describe("I3 review round 1: dọn .render/history-<id> sau khi cất video thành công", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("GITHUB_ACTIONS=true → xoá sạch dir sau keepVideo thành công (cache không tích lại trên CI)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-cleanup-ci-"));
    vi.stubEnv("GITHUB_ACTIONS", "true");
    await buildHistoryVideo({ videoId: 15, chapter: historyChapter, dir, track: new Tracker(15), recorder: fakeRecorder().recorder, renderers: renderers() });
    await expect(stat(dir)).rejects.toThrow();
  });

  it("không có GITHUB_ACTIONS (dev/test) → giữ dir, không dọn", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-cleanup-dev-"));
    // Ép rỗng, không tin môi trường xung quanh test thật sự KHÔNG có GITHUB_ACTIONS — test tự chạy trong CI
    // (chính GitHub Actions) sẽ có biến này =true thật, làm ca "không có GITHUB_ACTIONS" sai mà vẫn xanh.
    vi.stubEnv("GITHUB_ACTIONS", "");
    await buildHistoryVideo({ videoId: 16, chapter: historyChapter, dir, track: new Tracker(16), recorder: fakeRecorder().recorder, renderers: renderers() });
    expect((await stat(dir)).isDirectory()).toBe(true);
  });
});

it("refuses to promote an upload when another run has replaced the source", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "history-rebuild-race-"));
  historyDb.canonicalUpdateWon = false;
  try {
    await expect(buildHistoryVideo({
      videoId: 7, chapter: historyChapter, dir, track: new Tracker(7), recorder: fakeRecorder().recorder, renderers: renderers(),
    })).rejects.toThrow("đã đổi");
  } finally {
    historyDb.canonicalUpdateWon = true;
  }
});

it("fails history finalization when the long upload returns no asset ID", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "history-missing-artifact-"));
  vi.mocked(uploadAsset).mockResolvedValueOnce(undefined);
  const { recorder } = fakeRecorder();
  await expect(buildHistoryVideo({
    videoId: 7, chapter: historyChapter, dir, track: new Tracker(7), recorder, renderers: renderers(),
  })).rejects.toThrow(/long\.mp4/);
});

it("Colorist preserves the first grade when it cannot replace it in an encoded card", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "history-card-grade-"));
  const edit = vi.mocked(runHistoryFilmEditor).getMockImplementation()!;
  vi.mocked(runHistoryFilmEditor).mockImplementationOnce(async (input) => {
    const result = await edit(input);
    const shots = result.edl.shots.map((shot, index) => index === 1 ? { ...shot, grade: "night" as const } : shot);
    return { ...result, edl: { ...result.edl, shots } };
  });
  vi.mocked(shouldPrepareCrewMedia).mockResolvedValueOnce(true);
  vi.mocked(prepareCrewMedia).mockImplementationOnce(async ({ edl }) => ({
    edl: { ...edl, shots: edl.shots.map((shot, index) => index === 1 ? { ...shot, grade: "sepia_cold" } : shot) },
    clips: new Map(),
  }));
  vi.mocked(ffmpeg).mockClear();
  const render = renderers();
  const { recorder } = fakeRecorder();
  await buildHistoryVideo({ videoId: 8, chapter: historyChapter, dir, track: new Tracker(8), recorder, renderers: render });

  expect(render.card).toHaveBeenCalledWith(expect.objectContaining({ grade: "night" }));
  expect(vi.mocked(ffmpeg).mock.calls.some(([args]) => args.at(-1)?.endsWith("crew-scene.mp4"))).toBe(false);
  expect(JSON.parse(await readFile(path.join(dir, "edl.json"), "utf8")).shots[1].grade).toBe("night");
});

describe("dựng nhiều lượt (HISTORY-MULTIPASS §1 AC-1/AC-2/AC-3 + review round 1 C1/C2)", () => {
  afterEach(() => {
    vi.mocked(outOfBudget).mockImplementation(realOutOfBudget.fn);
  });

  async function writeCachedScene(dir: string, index: number, result: { kind: "art" | "map" | "card" | "terrain"; images: ArtImage[] }) {
    const paths = sceneArtifactPaths(dir, index);
    await mkdir(path.dirname(paths.mp4), { recursive: true });
    await writeFile(paths.mp4, Buffer.alloc(2048, "x")); // > ngưỡng file dở dang — duration() đã giả 100s ở vi.mock("./ffmpeg") trên đầu file
    // readSceneResult (MINOR review round 2) kiểm images[].file còn trên đĩa — ghi file giả cho mỗi ảnh ghi công.
    for (const image of result.images) await writeFile(image.file, "ảnh");
    await writeSceneResult(paths, sceneFingerprint(FAKE_SHOTS[index]), { ...result, transientFailure: false });
  }

  it("AC-2/AC-3: cảnh đã có mp4+json hợp lệ + vân tay khớp từ lượt trước → dùng lại, KHÔNG gọi renderer, vẫn đủ ghi công ảnh", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-cache-"));
    const cachedArt = art({ title: "File:CachedArt.jpg", file: path.join(dir, "cached-art.jpg") });
    await writeCachedScene(dir, 0, { kind: "art", images: [cachedArt] });
    const render = renderers();
    const { recorder } = fakeRecorder();
    const result = await buildHistoryVideo({ videoId: 9, chapter: historyChapter, dir, track: new Tracker(9), recorder, renderers: render });
    expect(render.findArt).not.toHaveBeenCalled();
    expect(render.drawArt).not.toHaveBeenCalled();
    expect(render.art).not.toHaveBeenCalled();
    // Cảnh thứ 2 (map, không có địa danh đã biết) không có cache — vẫn tự lùi cấp về thẻ chữ như cũ.
    expect(render.card).toHaveBeenCalledTimes(1);
    expect(result.images).toContainEqual(cachedArt);
  });

  it("C2: vân tay cất lệch với shot hiện tại (giọng đọc đổi bộ máy) → KHÔNG dùng lại, dựng lại thật", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-fp-mismatch-"));
    const paths = sceneArtifactPaths(dir, 0);
    await mkdir(path.dirname(paths.mp4), { recursive: true });
    await writeFile(paths.mp4, Buffer.alloc(2048, "x"));
    // Vân tay của MỘT shot khác (as nếu cues đổi do giọng đọc đổi bộ máy) — không khớp shot thật ở index 0.
    await writeSceneResult(paths, { kind: "art", from: 9, to: 9, start: 99, end: 100 }, { kind: "art", images: [], transientFailure: false });
    const render = renderers();
    const { recorder } = fakeRecorder();
    await buildHistoryVideo({ videoId: 12, chapter: historyChapter, dir, track: new Tracker(12), recorder, renderers: render });
    expect(render.findArt).toHaveBeenCalledTimes(1); // dựng lại thật, không dùng cache lệch vân tay
  });

  it("C1: artFor lùi cấp vì AI hết lượt (transient) → KHÔNG cất scene.json, lượt sau thử vẽ lại", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-transient-"));
    const render = renderers({
      findArt: vi.fn(async () => []),
      drawArt: vi.fn(async () => { throw new QuotaExhaustedError("Hết lượt vẽ ảnh"); }),
    });
    const { recorder } = fakeRecorder();
    await buildHistoryVideo({ videoId: 13, chapter: historyChapter, dir, track: new Tracker(13), recorder, renderers: render });
    expect(render.card).toHaveBeenCalledTimes(2); // cảnh "art" lùi cấp transient + cảnh "map" lùi cấp nghiệp vụ (không có địa danh) — cả hai đều ra thẻ chữ, hành vi không đổi
    const paths = sceneArtifactPaths(dir, 0);
    await expect(readFile(paths.json, "utf8")).rejects.toThrow(); // KHÔNG cất — lượt sau phải thử vẽ lại, không đóng băng thẻ chữ (video #10000)
  });

  it("C1: artFor lùi cấp ĐÚNG nghiệp vụ (không có artQuery/artPrompt) → vẫn cất scene.json như cũ", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-business-fallback-"));
    const noQuery = { ...FAKE_SHOTS[0], artQuery: undefined, artPrompt: undefined };
    const render = renderers();
    const { recorder } = fakeRecorder();
    vi.mocked(scenesToShots).mockReturnValueOnce([noQuery, FAKE_SHOTS[1]]);
    await buildHistoryVideo({ videoId: 14, chapter: historyChapter, dir, track: new Tracker(14), recorder, renderers: render });
    const paths = sceneArtifactPaths(dir, 0);
    await expect(readFile(paths.json, "utf8")).resolves.toContain("\"kind\":\"card\"");
  });

  it("AC-1: hết ngân sách dựng cảnh giữa lượt → dừng sạch (HistoryScenesPendingError), KHÔNG ghép/QC tiếp, chưa dựng cảnh nào thì báo đủ số", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-budget-"));
    const render = renderers();
    const { recorder } = fakeRecorder();
    vi.mocked(outOfBudget).mockReturnValue(true);
    const build = buildHistoryVideo({ videoId: 10, chapter: historyChapter, dir, track: new Tracker(10), recorder, renderers: render });
    await expect(build).rejects.toBeInstanceOf(HistoryScenesPendingError);
    await expect(build).rejects.toBeInstanceOf(QuotaExhaustedError);
    await expect(build).rejects.toThrow(/dựng 0\/2 cảnh, còn 2 cảnh/);
    // I1 review round 2: 0 cảnh MỚI dựng lượt này — historyAuto phải thấy đúng để KHÔNG tự đẩy lượt kế vô hạn.
    const error = await build.catch((e: unknown) => e) as InstanceType<typeof HistoryScenesPendingError>;
    expect(error.builtThisPass).toBe(0);
    expect(render.art).not.toHaveBeenCalled();
    expect(render.card).not.toHaveBeenCalled();
    expect(render.findArt).not.toHaveBeenCalled();
  });

  it("AC-1+AC-2: một cảnh dùng lại từ cache, cảnh còn lại hết ngân sách → báo đúng số cảnh xong/còn lại", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-partial-"));
    await writeCachedScene(dir, 0, { kind: "art", images: [art({ title: "File:CachedArt2.jpg", file: path.join(dir, "cached-art-2.jpg") })] });
    const render = renderers();
    const { recorder } = fakeRecorder();
    vi.mocked(outOfBudget).mockReturnValue(true);
    const build = buildHistoryVideo({ videoId: 11, chapter: historyChapter, dir, track: new Tracker(11), recorder, renderers: render });
    await expect(build).rejects.toThrow(/dựng 1\/2 cảnh, còn 1 cảnh/);
    // I1 review round 2: cảnh "dựng xong" duy nhất của lượt này đến từ CACHE, không tính là cảnh MỚI.
    const error = await build.catch((e: unknown) => e) as InstanceType<typeof HistoryScenesPendingError>;
    expect(error.builtThisPass).toBe(0);
    expect(render.card).not.toHaveBeenCalled();
    expect(render.art).not.toHaveBeenCalled();
  });

  it("I1 review round 2: dựng được 1 cảnh MỚI rồi mới hết ngân sách → builtThisPass=1, historyAuto được phép đẩy lượt kế", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-progress-"));
    const render = renderers();
    const { recorder } = fakeRecorder();
    // Cảnh đầu tiên worker chạm tới còn ngân sách (dựng được), cảnh sau hết — bất kể cảnh nào "tới trước"
    // (pool() song song), kết quả tổng vẫn đúng 1 cảnh mới / 1 cảnh còn lại vì cả 2 shot đều chưa có cache.
    let calls = 0;
    vi.mocked(outOfBudget).mockImplementation(() => calls++ > 0);
    const build = buildHistoryVideo({ videoId: 18, chapter: historyChapter, dir, track: new Tracker(18), recorder, renderers: render });
    await expect(build).rejects.toThrow(/dựng 1\/2 cảnh, còn 1 cảnh/);
    const error = await build.catch((e: unknown) => e) as InstanceType<typeof HistoryScenesPendingError>;
    expect(error.builtThisPass).toBe(1);
  });

  it("review round 3: cảnh mới duy nhất xử lý được lượt này đều transientFailure (Commons+AI sập) → builtThisPass=0, KHÔNG đẩy lượt kế dù done=1 (guard I1 phải bắt đúng, không chỉ đếm `done`)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-transient-progress-"));
    // Cả hai shot đều "art" và dùng renderer luôn hỏng (Commons + AI vẽ) — bất kể cảnh nào tới trước
    // (pool() song song) hay bị outOfBudget chặn, cảnh dựng xong vẫn luôn là transientFailure, không cất.
    vi.mocked(scenesToShots).mockReturnValueOnce([
      FAKE_SHOTS[0],
      { ...FAKE_SHOTS[0], from: 1, to: 1, start: 5, end: 10 },
    ]);
    const render = renderers({
      findArt: vi.fn(async () => { throw new Error("Commons 503"); }),
      drawArt: vi.fn(async () => { throw new Error("hết lượt vẽ"); }),
    });
    const { recorder } = fakeRecorder();
    let calls = 0;
    vi.mocked(outOfBudget).mockImplementation(() => calls++ > 0);
    const build = buildHistoryVideo({ videoId: 19, chapter: historyChapter, dir, track: new Tracker(19), recorder, renderers: render });
    await expect(build).rejects.toThrow(/dựng 1\/2 cảnh, còn 1 cảnh/);
    const error = await build.catch((e: unknown) => e) as InstanceType<typeof HistoryScenesPendingError>;
    expect(error.builtThisPass).toBe(0);
  });
});

describe("AC-5: khoá cache render.yml theo video_id — hai video dựng dở không lấy nhầm cache của nhau", () => {
  it("restore/save dùng khoá render-<video_id>-<run_id> + restore-keys render-<video_id>-", async () => {
    const yaml = await readFile(path.join(import.meta.dirname, "..", ".github", "workflows", "render.yml"), "utf8");
    expect(yaml).toContain("key: render-${{ inputs.video_id }}-${{ github.run_id }}");
    expect(yaml).toContain("restore-keys: render-${{ inputs.video_id }}-");
  });
});
