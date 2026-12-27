import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { defaultEdl, type DirectorShot } from "@/lib/crew/edl";
import { assembleLifeTeaser } from "@/lib/story/life-teaser";
import { installPromptPack } from "@/lib/prompts/store";
import { fixturePlaybook } from "../tests/fixtures/life-meta-playbook";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";
import { LIFE_TTS_VOICE } from "@/lib/story/life";
import { LifeElderTopicGroup } from "@/lib/story/enums/LifeElderTopicGroup.enum";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import * as ffmpegTools from "./ffmpeg";
import * as tts from "./tts-vieneu";
import { notify } from "@/lib/notify";
import { QuotaExhaustedError } from "@/lib/ai";
import { WebArtistPendingError } from "@/lib/web-artist/web-artist";
import { PublicationStateUnrecorded } from "./youtube-publication-unrecorded";
import { narrationTextHash, recordedNarrationKey } from "./recorded-narration";
import { renderVideo } from "./render";
import { VIENEU_VOICE_MALE } from "./tts-vieneu";

const fixture = vi.hoisted(() => ({
  heldEdit: {} as Record<string, unknown>,
  storedAssets: {} as Record<string, number>, release: vi.fn(), download: vi.fn(), uploaded: vi.fn(), lettering: vi.fn(), webImages: vi.fn(), cast: vi.fn(), prefetch: vi.fn(),
  createdAt: new Date(0),
  youtubeId: "uploaded" as string | null, metadataIssues: undefined as string[] | undefined, metaCalls: 0, captions: {} as Record<string, unknown>,
  settings: new Map<string, unknown>(), deleteFails: false,
  profile: null as { age: number; gender: string; topicGroup: string } | null, body: null as string | null,
  elderRewriteHeld: false, videoId: -process.pid, assetId: 517, episodeChapters: 0, format: null as VisualFormat | null,
  voice: { gender: "female", age: 63 }, text: "Tôi trở về ngôi nhà cũ.",
  cues: [
    { start: 0, end: 1, text: "Cánh cổng đã khóa." },
    { start: 1, end: 2, text: "Chuyện bắt đầu từ sáng hôm ấy." },
    { start: 2, end: 3, text: "Tôi trở về ngôi nhà cũ." },
  ],
  credit: "Video nền Pixabay: Ngọc Lan",
  assets: vi.fn(), compositor: vi.fn(), voiceEngine: vi.fn(), movie: vi.fn(),
  revision: vi.fn(), snapshot: vi.fn(), saveManual: vi.fn(), persist: vi.fn(), dropPreviews: vi.fn(),
}));
/** Khoá `app_settings` mà điều kiện truy vấn nhắm tới. */
const settingKeyOf = (predicate: SQL) => String(new PgDialect().sqlToQuery(predicate).params[0]);
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: (table: unknown) => ({ where: async (predicate: SQL) => {
      if (table === appSettings) {
        const key = settingKeyOf(predicate);

        return fixture.settings.has(key) ? [{ value: fixture.settings.get(key) }] : [];
      }

      if (table === videos) return [{ id: fixture.videoId, chapterId: 2, createdAt: fixture.createdAt, visualFormat: fixture.format, assets: fixture.storedAssets, radioClipIds: [71, 71], meta: { title: "Bản cũ", elderRewriteState: "approved", ...fixture.heldEdit }, youtubeVideoId: fixture.youtubeId }];
      if (table === chapters) return [{ elderRewriteHeld: fixture.elderRewriteHeld, id: 2, seriesId: 3, number: 1, title: "Người Cha Nghèo Đến Dự Đám Cưới Con Gái", outline: "Tôi trở về", elderProfile: fixture.profile, content: assembleLifeTeaser(fixture.cues[0].text, fixture.cues[1].text, fixture.body ?? fixture.text) }];
      if (table === series) return [{ id: 3, channel: "chuyen-doi", genre: "Chuyện đời", title: "Bộ truyện", episodeChapters: fixture.episodeChapters, ttsVoice: "male" }];
      return [];
    } }) }),
    update: () => ({ set: fixture.persist }),
    insert: (table: unknown) => ({ values: (row: { key: string; value: unknown }) => {
      if (table === appSettings) fixture.settings.set(row.key, row.value);

      return { onConflictDoUpdate: async () => undefined };
    } }),
    delete: () => ({ where: async (predicate: SQL) => {
      if (fixture.deleteFails) throw new Error("DB chập");
      fixture.settings.delete(settingKeyOf(predicate));
    } }),
  }),
}));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: () => false }));
vi.mock("./schedule", async (original) => ({ ...await original<typeof import("./schedule")>(), keepOrNextSlot: async () => new Date() }));
vi.mock("./render-dispatch", () => ({ claimRenderJob: () => ({ state: "claimed", publishAt: new Date() }) }));
vi.mock("./crew", () => ({
  runUrl: () => null, CrewRecorder: class { start() { return { done: vi.fn(), fail: vi.fn() }; } },
}));
vi.mock("@/lib/ai/job-usage", () => ({ recordLocalDuration: vi.fn() }));
vi.mock("@/lib/notify", async (original) => ({ ...await original<typeof import("@/lib/notify")>(), notify: vi.fn() }));
vi.mock("@/lib/trends", () => ({ loadTrends: vi.fn(), freshInsights: vi.fn(), seoHints: vi.fn() }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: () => "", withCrewLessons: ({ text }: { text: string }) => text }));
vi.mock("@/lib/seo-optimize", () => ({ AI_NOTE: "AI", optimizeMeta: (meta: unknown) => ({ meta }) }));
vi.mock("@/lib/ai", async (original) => ({ ...await original<typeof import("@/lib/ai")>(), textProvider: () => ({ lastModel: "fixture" }) }));
vi.mock("./hero", () => ({ heroRef: () => ({ look: "áo xanh", file: null }) }));
vi.mock("./prompts", () => ({
  loadLifePublicationContext: async () => ({ playbook: fixturePlaybook, channel: { name: "Kênh thử", url: "" } }),
  scenePrompts: () => [{ prompt: "Nhà cũ", action: false }],
  metaRequest: () => ({ system: "", prompt: "" }), scenesRequest: () => ({ system: "", prompt: "" }),
  videoMeta: () => {
    fixture.metaCalls += 1;

    return { title: "Người Cha Nghèo Đến Dự Đám Cưới Con Gái", description: "Mô tả", tags: [], shortTitle: "Short", shortDescription: "Mô tả", thumbnailPrompt: "portrait", thumbnailText: "NHÀ CŨ", characterLook: "áo xanh", metadataIssues: fixture.metadataIssues, ...fixture.captions };
  },
}));
vi.mock("./voice-cast", async (original) => ({ ...await original<typeof import("./voice-cast")>(),
  directScript: (text: string) => {
    fixture.cast();

    return { narrator: fixture.voice, characters: [], turns: [{ speaker: "narrator", style: "", text }] };
  },
}));
vi.mock("./tts-kaggle", async (original) => ({ ...await original<typeof import("./tts-kaggle")>(), prefetchKaggleTts: fixture.prefetch }));
vi.mock("./voice-engines-policy", async (original) => ({ ...await original<typeof import("./voice-engines-policy")>(), narrateUsingEngines: fixture.voiceEngine }));
vi.mock("@/lib/story/life-director", async (original) => ({ ...await original<typeof import("@/lib/story/life-director")>(),
  directLifeStory: () => ({ cast: [], places: [] }),
  lifeScenesFromDirection: () => ({ scenes: [{ start: 0, end: 3, text: fixture.text }], prompts: [{ action: false, prompt: "Cảnh nhà cũ", hero: false }] }),
}));
vi.mock("./crew/film-editor", () => ({ prepareRenderEdit: ({ shots }: { shots: DirectorShot[] }) => ({ edl: defaultEdl(shots, "chuyen-doi") }) }));
vi.mock("./crew/pre-render", () => ({ refineEdlForRetention: ({ edl }: { edl: unknown }) => edl, shouldPrepareCrewMedia: () => false }));
vi.mock("./music-tracks", () => ({ approvedTracksByMood: () => ({}), isAiMusicFile: () => false }));
vi.mock("./life-score", () => ({ scoreLifeHook: () => [], renderLifeScore: () => null, lifeMusicPlan: () => [] }));
vi.mock("./sfx-release", () => ({ generatedSfxTrack: () => null }));
vi.mock("./images", () => ({ imagesReady: () => true, drawImage: async () => "fixture", imageRouting: async () => [{ provider: "cloudflare", model: "" }] }));
vi.mock("@/lib/web-artist/queue", () => ({ webArtistQueueState: async () => ({ pending: 0, total: 0 }), clearWebArtistQueue: async () => undefined, registerWebImages: async (_video: number, requests: unknown) => fixture.webImages(requests), listDoneWebImages: async () => [] }));
vi.mock("./life-thumb-lettering", () => ({ renderLifeThumbnailLettering: async (lines: readonly string[]) => {
  fixture.lettering(lines.join(" "));

  return Buffer.from("png");
} }));
vi.mock("./ffmpeg", async (original) => ({ ...await original<typeof import("./ffmpeg")>(),
  ffmpeg: async (args: string[]) => writeFile(args[args.length - 1], "encoded"),
}));
vi.mock("./render-kaggle", async (original) => ({ ...await original<typeof import("./render-kaggle")>(),
  shouldRenderOnKaggle: () => true, renderOnKaggle: fixture.movie,
}));
vi.mock("./radio-assets", () => ({ prepareRadioAssets: fixture.assets }));
vi.mock("./radio-compositor", () => ({ renderRadioVideo: fixture.compositor }));
vi.mock("./section-preview", () => ({ dropSectionPreviews: fixture.dropPreviews, SectionPreviews: class { settle = async () => undefined; } }));
vi.mock("./life-revision", () => ({ runLifeRevision: fixture.revision }));
vi.mock("./manual-life-input", () => ({ snapshotLifeInput: fixture.snapshot }));
vi.mock("@/lib/crew/edl-draft", () => ({ saveManualSource: fixture.saveManual }));
vi.mock("./playlist", () => ({ seriesPlaylist: () => null }));
vi.mock("./description", () => ({ segmentsFromCues: () => [], enrichDescription: (meta: unknown) => meta }));
vi.mock("@/lib/crew/publish-policy", () => ({ publishPolicy: () => ({}) }));
vi.mock("./crew/revision", () => ({ reviewFinalExport: () => ({ decision: "publish", issues: [] }), videoQcFromRevision: (review: unknown) => review }));
vi.mock("./youtube", () => ({ autoPublishEligible: () => false }));
vi.mock("./release", async (original) => ({
  ...await original<typeof import("./release")>(),
  ensureRelease: fixture.release, downloadReleaseAsset: fixture.download, restoreImages: () => 0, restoreTts: () => 0, saveTts: vi.fn(async () => undefined),
  savePlanCache: vi.fn(async () => undefined), fitForRelease: (file: string) => file,
  uploadAsset: async (_video: number, release: number | null, file: string) => {
    fixture.uploaded(file);

    return release ? fixture.assetId : undefined;
  },
}));

let work: string;
beforeEach(async () => {
  fixture.heldEdit = {};
  fixture.storedAssets = {};
  fixture.youtubeId = "uploaded";
  fixture.metadataIssues = undefined;
  fixture.metaCalls = 0;
  fixture.captions = {};
  fixture.settings.clear();
  fixture.deleteFails = false;
  fixture.profile = null;
  fixture.body = null;
  fixture.elderRewriteHeld = false;
  vi.clearAllMocks();
  fixture.episodeChapters = 0;
  installPromptPack({ ...buildFixturePack(), "life.voice_male_title_cues": { list: ["người cha"] } });
  vi.stubEnv("VIDIQ_API_KEY", "");
  vi.stubEnv("TTS_ENGINE", "vieneu");
  vi.stubEnv("TTS_HOST", "local");
  vi.stubEnv("GITHUB_ACTIONS", "");
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected network call"); }));
  work = await mkdtemp(path.join(tmpdir(), "radio-dispatch-"));
  const resolve = path.resolve;
  vi.spyOn(path, "resolve").mockImplementation((...parts: string[]) => parts[0] === `.render/video-${fixture.videoId}` || parts[0] === "pipeline/music" ? work : resolve(...parts));
  fixture.release.mockReturnValue(1);
  fixture.download.mockImplementation((assetId: number, file: string) => writeFile(file, `asset-${assetId}`));
  fixture.persist.mockReturnValue({ where: async () => undefined });
  fixture.voiceEngine.mockImplementation(({ engines }) => ({ engine: engines[0], result: { seconds: 3, cues: fixture.cues, audio: "voice.wav" } }));
  fixture.assets.mockResolvedValue({
    portrait: "host.png", seconds: 3, backgrounds: [{ seconds: 3, file: "rice.mp4" }],
    segments: [{ seconds: 3, query: "rice fields" }], radioClipIds: [37], stockCredit: fixture.credit, imagesUsed: 1,
  });
  fixture.movie.mockResolvedValue({ gpuSeconds: 1, megabytes: 1, drift: 0 });
  fixture.revision.mockImplementation(({ file }) => ({ file, measured: 3, problems: [], qc: { issues: [] }, decision: "publish" }));
  fixture.snapshot.mockResolvedValue({ name: "scene-input" });
  fixture.saveManual.mockResolvedValue(undefined);
});
afterEach(async () => {
  installPromptPack(buildFixturePack());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (work) await rm(work, { recursive: true, force: true });
});

it("AC-1 radio binds the fixed male narrator, stock attribution and original captions to the exported asset", async () => {
  fixture.format = VisualFormat.RADIO;
  await renderVideo(fixture.videoId);
  expect(fixture.assets).toHaveBeenCalledWith(expect.objectContaining({ cues: fixture.cues }));
  expect(fixture.assets.mock.calls[0][0]).not.toHaveProperty("characterLook");
  expect(fixture.assets.mock.calls[0][0]).not.toHaveProperty("narrator");
  expect(fixture.voiceEngine).toHaveBeenCalledWith(expect.objectContaining({ engines: expect.arrayContaining([expect.objectContaining({ narrator: VIENEU_VOICE_MALE })]) }));
  expect(fixture.compositor).toHaveBeenCalledWith(expect.objectContaining({
    portrait: "host.png", channel: "Chuyện Đời Lắng Đọng", backgrounds: [{ seconds: 3, file: "rice.mp4" }],
    narration: { audio: "voice.wav", seconds: 3, cues: fixture.cues },
  }));
  expect(await readFile(path.join(work, "youtube.txt"), "utf8")).toContain(fixture.credit);
  expect(fixture.persist).toHaveBeenCalledWith(expect.objectContaining({ status: "published",
    meta: expect.objectContaining({ elderRewriteState: "approved", lifeMetadataVersion: fixturePlaybook.version, exportCaptions: { assetId: fixture.assetId, cues: fixture.cues },
      radioTimeline: expect.objectContaining({ assetId: fixture.assetId, narratorVoice: LIFE_TTS_VOICE }),
    }),
  }));
  const usageWrites = fixture.persist.mock.calls.map(([patch]) => patch).filter(patch => "radioClipIds" in patch);
  expect(usageWrites).toEqual([expect.objectContaining({ status: "published", radioClipIds: [37] })]);
  expect(usageWrites[0].meta).not.toHaveProperty("radioClipIds");
  expect(fixture.movie).not.toHaveBeenCalled();
  expect(fixture.revision).not.toHaveBeenCalled();
  expect(fixture.saveManual).not.toHaveBeenCalled();
});

it("AC-2 keeps usage of the last completed export after a failed radio rerender", async () => {
  fixture.format = VisualFormat.RADIO;
  fixture.compositor.mockRejectedValueOnce(new Error("Encoding failed"));

  await expect(renderVideo(fixture.videoId)).rejects.toThrow("Encoding failed");
  const writes = fixture.persist.mock.calls.map(([patch]) => patch);
  expect(writes).toContainEqual(expect.objectContaining({ status: "failed" }));
  expect(writes.every(patch => !("radioClipIds" in patch))).toBe(true);
});

it("AC-1 a legacy row without a format still exports scene images and its editable manual source", async () => {
  fixture.format = null;
  await renderVideo(fixture.videoId);
  expect(fixture.assets).not.toHaveBeenCalled();
  expect(fixture.compositor).not.toHaveBeenCalled();
  expect(fixture.voiceEngine).toHaveBeenCalledWith(expect.objectContaining({ engines: expect.arrayContaining([expect.objectContaining({ narrator: VIENEU_VOICE_MALE })]) }));
  expect(fixture.movie).toHaveBeenCalledWith(expect.objectContaining({ imageFiles: new Map([[0, path.join(work, "long-img-0.jpg")]]) }));
  expect(fixture.revision).toHaveBeenCalledOnce();
  expect(fixture.snapshot).toHaveBeenCalledWith(expect.objectContaining({ voice: "voice.wav", manifest: expect.objectContaining({ prompts: [expect.objectContaining({ prompt: "Cảnh nhà cũ" })] }) }));
  expect(fixture.saveManual).toHaveBeenCalledWith(fixture.videoId, expect.objectContaining({ assetId: fixture.assetId, cues: fixture.cues, bundle: { name: "scene-input" } }));
});


it("AC-2 clears previous radio usage only when an internal episode chapter finishes", async () => {
  fixture.format = VisualFormat.RADIO;
  fixture.episodeChapters = 3;
  vi.spyOn(tts, "speakVieneu").mockResolvedValue(undefined);
  vi.spyOn(ffmpegTools, "duration").mockResolvedValue(3);
  vi.spyOn(ffmpegTools, "ffmpegLog").mockResolvedValue("");

  await renderVideo(fixture.videoId);

  expect(fixture.assets).not.toHaveBeenCalled();
  const usageWrites = fixture.persist.mock.calls.map(([patch]) => patch).filter(patch => "radioClipIds" in patch);
  expect(usageWrites).toEqual([expect.objectContaining({ status: "ready", radioClipIds: [] })]);
});

it("local scene previews retain sceneFile without a Release", async () => {
  const { uploadScenePreview } = await import("./render");
  const sceneFile = vi.fn();
  await uploadScenePreview({ videoId: 1, releaseId: null, file: "/tmp/scene.png", which: "long", index: 3, track: { sceneFile } });
  expect(sceneFile).toHaveBeenCalledExactlyOnceWith("long", 3, "scene.png");
});

it("AC-8 defers a sibling video while the chapter is held for elder rewrite", async () => {
  fixture.elderRewriteHeld = true;
  fixture.format = VisualFormat.RADIO;

  await expect(renderVideo(fixture.videoId)).resolves.toBe("deferred");
  expect(fixture.compositor).not.toHaveBeenCalled();
});

it("keeps the original held revision and consent after publication metadata is rebuilt", async () => {
  fixture.format = VisualFormat.RADIO;
  fixture.heldEdit = { heldRevision: "original", editorialApproval: "original" };

  await renderVideo(fixture.videoId);

  expect(fixture.persist).toHaveBeenCalledWith(expect.objectContaining({
    status: "published", meta: expect.objectContaining(fixture.heldEdit),
  }));
});

describe.each([
  ["không có hồ sơ người kể", null],
  ["hồ sơ bà cụ 68 tuổi", { age: 68, gender: "female", topicGroup: LifeElderTopicGroup.InheritanceConflict }],
])("VOICE-NORTH chương chuyện đời %s", (_name, profile) => {
  it("AC-1 [YC-4][YC-5] dù cast TTS đoán người kể là nữ, bản dựng vẫn đọc ô male và ghi cùng giọng đó vào meta", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.profile = profile;
    fixture.body = "Bà Lài lặng lẽ ngồi bên hiên. Năm nay bà 68 tuổi. Con trai bà đòi sổ đỏ.";
    await renderVideo(fixture.videoId);
    expect(fixture.voiceEngine).toHaveBeenCalledWith(expect.objectContaining({ engines: [expect.objectContaining({ narrator: VIENEU_VOICE_MALE })] }));
    expect(fixture.persist).toHaveBeenCalledWith(expect.objectContaining({
      meta: expect.objectContaining({ radioTimeline: expect.objectContaining({ narratorVoice: LIFE_TTS_VOICE }) }),
    }));
  });

  it("AC-7 [YC-5] chương xưng tôi của bà cụ: vẫn dựng bằng giọng nam, không held, cảnh báo + báo chủ kênh", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.profile = profile;
    fixture.body = "Tôi là bà Lài, 68 tuổi. Chồng tôi mất sớm. Con trai tôi đòi sổ đỏ, tôi giữ lại 200 triệu đồng dưỡng già.";
    await renderVideo(fixture.videoId);
    expect(fixture.voiceEngine).toHaveBeenCalled();
    expect(fixture.persist).not.toHaveBeenCalledWith(expect.objectContaining({ status: "held" }));
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("ngôi ba"));
  });
});

/** Mọi lần ghi trạng thái cuối của bản xuất. */
const completedWrites = () => fixture.persist.mock.calls.map(([patch]) => patch).filter(patch => "radioClipIds" in patch);

/** Bản chữ chủ kênh đã duyệt; mô tả còn mục lục và ghi công của bản dựng cũ. */
const APPROVED_COPY = {
  ownerCopyApprovedAt: "2026-12-25T00:00:00.000Z",
  title: "Tiêu đề chủ kênh duyệt", tags: ["thẻ duyệt"], shortTitle: "Short duyệt", shortDescription: "Mô tả Short duyệt",
  thumbnailText: "Con trai bỏ mẹ ở bến xe", thumbnailTextConfront: "Mẹ già đứng đợi con cả ngày", thumbnailTextReversal: "Tối đó mẹ không về nhà ai",
};
const APPROVED_DESCRIPTION = "Tiêu đề chủ kênh duyệt\n\nLời dẫn duyệt\n\n00:00 Mốc cũ\n1:12:30 Mốc cũ hai\n\nAI\n\nNhạc nền: Bài cũ\nLicensed under Creative Commons\nhttp://creativecommons.org\n\nVideo nền Pixabay: Người cũ";
/** Tên các ảnh thumbnail mà lượt dựng tải lên release. */
const uploadedThumbs = () => fixture.uploaded.mock.calls.map(([file]) => path.basename(file)).filter((name) => /^thumb(nail|-[abc])\.jpg$/.test(name));

describe("CH42-VOICE dựng bằng bản thu chủ kênh đã duyệt", () => {
  const recordedCues = [{ start: 0, end: 2.5, text: "Cửa khóa bên ngoài." }, { start: 2.5, end: 3, text: "Má ơi." }];
  const spokenChapter = () => assembleLifeTeaser(fixture.cues[0].text, fixture.cues[1].text, fixture.text);
  const storeRecording = (content: string) => fixture.settings.set(recordedNarrationKey(fixture.videoId), {
    version: 1, textHash: narrationTextHash(content), audioAssetId: 88, seconds: 3, voice: "Mỹ Duyên", narrator: { gender: "female", age: 63 }, cues: recordedCues,
  });
  beforeEach(() => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    vi.spyOn(ffmpegTools, "duration").mockResolvedValue(3);
  });

  it("AC-7 [YC-1] video không phải kiểu radio thì báo lỗi rõ", async () => {
    storeRecording(spokenChapter());
    fixture.format = null;

    await expect(renderVideo(fixture.videoId)).rejects.toThrow("chỉ dùng cho video radio");
  });

  it("AC-1 [YC-1] dùng file thu và phụ đề của nó, không phân vai, không đọc lại, không đẩy Kaggle", async () => {
    storeRecording(spokenChapter());
    vi.stubEnv("TTS_HOST", "kaggle");

    await renderVideo(fixture.videoId);

    expect(fixture.cast).not.toHaveBeenCalled();
    expect(fixture.prefetch).not.toHaveBeenCalled();
    expect(await readFile(path.join(work, "narration.wav"), "utf8")).toBe("encoded");
    expect(completedWrites()[0].meta.ttsEngine).toBe("vieneu");
    expect(fixture.voiceEngine).not.toHaveBeenCalled();
    expect(fixture.download).toHaveBeenCalledWith(88, expect.stringContaining(work));
    expect(fixture.compositor).toHaveBeenCalledWith(expect.objectContaining({ narration: { audio: path.join(work, "narration.wav"), seconds: 3, cues: recordedCues } }));
    expect(completedWrites()[0].meta.exportCaptions.cues).toEqual(recordedCues);
  });

  it("AC-2 [YC-1] ảnh người kể theo bản thu", async () => {
    storeRecording(spokenChapter());

    await renderVideo(fixture.videoId);

    expect(fixture.assets).toHaveBeenCalledWith(expect.objectContaining({ recordedNarrator: { gender: "female", age: 63 } }));
  });

  it("AC-3 [YC-1] chữ chương đổi sau khi thu thì dừng, không lùi về giọng máy", async () => {
    storeRecording("Chữ của bản thu cũ.");

    await expect(renderVideo(fixture.videoId)).rejects.toThrow("Bản thu không khớp chữ chương");

    expect(fixture.voiceEngine).not.toHaveBeenCalled();
    expect(fixture.release).not.toHaveBeenCalledWith(fixture.videoId, true);
  });

  it("AC-6 [YC-1] giữ release đang chứa file thu", async () => {
    storeRecording(spokenChapter());

    await renderVideo(fixture.videoId);

    expect(fixture.release).toHaveBeenCalledWith(fixture.videoId, false);
  });

  it("AC-5 [YC-1] ca âm: không có bản thu thì vẫn đọc bằng bộ máy giọng nam", async () => {
    await renderVideo(fixture.videoId);

    expect(fixture.voiceEngine).toHaveBeenCalledWith(expect.objectContaining({ engines: [expect.objectContaining({ narrator: VIENEU_VOICE_MALE })] }));
    expect(fixture.release).toHaveBeenCalledWith(fixture.videoId, true);
    expect(fixture.assets.mock.calls[0][0].recordedNarrator).toBeUndefined();
  });
});

describe("KEEP-APPROVED-META dựng lại video chủ kênh đã duyệt chữ và ảnh", () => {
  beforeEach(() => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.heldEdit = { ...APPROVED_COPY, description: APPROVED_DESCRIPTION };
    fixture.storedAssets = { "long.mp4": 11, "thumbnail.jpg": 21, "thumb-a.jpg": 22, "thumb-b.jpg": 23, "thumb-c.jpg": 24 };
  });

  it("AC-1 [YC-1] mọi lần ghi meta đều giữ tiêu đề, thẻ, chữ ảnh và dấu đã duyệt", async () => {
    await renderVideo(fixture.videoId);

    const metas = fixture.persist.mock.calls.map(([patch]) => patch.meta).filter((meta) => meta?.title);
    expect(metas.length).toBeGreaterThan(1);
    for (const meta of metas) {
      expect(meta).toMatchObject(APPROVED_COPY);
    }
  });

  it("AC-2 [YC-1] mô tả giữ lời dẫn đã duyệt, bỏ mục lục và ghi công của bản dựng cũ", async () => {
    await renderVideo(fixture.videoId);

    const [{ meta }] = completedWrites();
    expect(meta.description).toBe(`Tiêu đề chủ kênh duyệt\n\nLời dẫn duyệt\n\nAI\n\n${fixture.credit}`);
  });

  it("AC-3 [YC-1] không xoá release cũ, dùng lại đúng thumbnail đã duyệt", async () => {
    await renderVideo(fixture.videoId);

    expect(fixture.release).toHaveBeenCalledWith(fixture.videoId, false);
    expect(fixture.download).toHaveBeenCalledWith(21, path.join(work, "thumbnail.jpg"));
    expect(await readFile(path.join(work, "thumbnail.jpg"), "utf8")).toBe("asset-21");
    expect(uploadedThumbs()).toEqual([]);
  });

  it("AC-4 [YC-1] metadata AI mới trượt kiểm định không giữ video có chữ đã duyệt", async () => {
    fixture.metadataIssues = ["tags: thiếu"];

    await renderVideo(fixture.videoId);

    const [{ status, meta }] = completedWrites();
    expect(status).not.toBe("held");
    expect(meta.metadataIssues).toBeUndefined();
  });

  it("AC-5 [YC-1] tải thumbnail đã duyệt lỗi thì dừng trước khi đọc giọng, không vẽ ảnh thay", async () => {
    fixture.download.mockRejectedValue(new Error("mất mạng"));

    await expect(renderVideo(fixture.videoId)).rejects.toThrow("mất mạng");

    expect(fixture.voiceEngine).not.toHaveBeenCalled();
    expect(uploadedThumbs()).toEqual([]);
  });

  it("AC-6 [YC-1] thumbnail đã mất thì vẽ lại bằng đúng chữ đã duyệt", async () => {
    fixture.storedAssets = {};
    fixture.metadataIssues = ["thumbnailText: sai"];
    fixture.captions = { passedCaptionFields: [] };

    await renderVideo(fixture.videoId);

    expect(fixture.download).not.toHaveBeenCalled();
    expect(completedWrites()[0].meta).toMatchObject(APPROVED_COPY);
    expect(uploadedThumbs()).toEqual(expect.arrayContaining(["thumb-a.jpg", "thumb-b.jpg", "thumb-c.jpg"]));
    const printed = fixture.lettering.mock.calls.map(([text]) => text);
    expect(printed).toEqual(["MẸ GIÀ ĐỨNG ĐỢI CON CẢ NGÀY", "CON TRAI BỎ MẸ Ở BẾN XE", "TỐI ĐÓ MẸ KHÔNG VỀ NHÀ AI"]);
  });

  it("AC-3 [YC-1] còn chờ extension vẽ chân dung thì không đòi vẽ thêm nền thumbnail", async () => {
    const portrait = { file: path.join(work, "host.png"), prompt: "Chân dung", width: 1024, height: 1024 };
    fixture.assets.mockRejectedValue(new WebArtistPendingError([portrait]));

    await expect(renderVideo(fixture.videoId)).resolves.toBe("deferred");

    const queued = JSON.stringify(fixture.webImages.mock.calls);
    expect(queued).toContain("host.png");
    expect(queued).not.toContain("thumb-");
  });

  it("AC-10 [YC-1] bản AI đã lưu ở lượt dựng trước không quay lại sau khi chủ kênh duyệt", async () => {
    fixture.heldEdit = {};
    await renderVideo(fixture.videoId);
    fixture.persist.mockClear();
    fixture.heldEdit = { ...APPROVED_COPY, description: APPROVED_DESCRIPTION };

    await renderVideo(fixture.videoId);

    expect(completedWrites()[0].meta).toMatchObject(APPROVED_COPY);
  });

  it("AC-10 [YC-1] chữ đã duyệt không lọt vào cache của bản AI", async () => {
    await renderVideo(fixture.videoId);
    fixture.persist.mockClear();
    fixture.heldEdit = {};

    await renderVideo(fixture.videoId);

    expect(completedWrites()[0].meta.title).toBe("Người Cha Nghèo Đến Dự Đám Cưới Con Gái");
  });

  it("AC-4 [YC-1] metadata AI trượt không nằm lại cho lần dựng sau", async () => {
    fixture.metadataIssues = ["tags: thiếu"];
    await renderVideo(fixture.videoId);

    await renderVideo(fixture.videoId);

    expect(fixture.metaCalls).toBe(2);
  });

  it("AC-6 [YC-1] meta cũ chỉ có một câu chữ ảnh: cả ba ảnh in câu đó, không in câu AI chưa duyệt", async () => {
    const { thumbnailText } = APPROVED_COPY;
    fixture.storedAssets = {};
    fixture.heldEdit = { ownerCopyApprovedAt: APPROVED_COPY.ownerCopyApprovedAt, title: APPROVED_COPY.title, tags: [], description: APPROVED_DESCRIPTION, thumbnailText, thumbnailTextReversal: "" };
    fixture.metadataIssues = ["thumbnailTextConfront: sai"];
    fixture.captions = { thumbnailTextConfront: "Vợ bán nhà đuổi chồng đi", passedCaptionFields: [] };

    await renderVideo(fixture.videoId);

    const printed = fixture.lettering.mock.calls.map(([text]) => text);
    expect(printed).toEqual(Array(3).fill(thumbnailText.toUpperCase()));
    expect(completedWrites()[0].meta.thumbnailTextConfront).not.toBe("Vợ bán nhà đuổi chồng đi");
  });

  it("AC-11 [YC-1] ảnh đã mất và chữ duyệt không in được thì dừng trước khi đọc giọng", async () => {
    fixture.storedAssets = {};
    fixture.heldEdit = { ...APPROVED_COPY, thumbnailText: "MẸ", description: APPROVED_DESCRIPTION };

    await expect(renderVideo(fixture.videoId)).rejects.toThrow("Câu thumbnail");

    expect(fixture.voiceEngine).not.toHaveBeenCalled();
  });

  it("AC-12 [YC-1] AI đã viết lại cả truyện thì chữ duyệt cũ hết hiệu lực", async () => {
    fixture.heldEdit = { ...APPROVED_COPY, description: APPROVED_DESCRIPTION, ownerFeedbackSuperseded: true };

    await renderVideo(fixture.videoId);

    const [{ meta }] = completedWrites();
    expect(meta.title).toBe("Người Cha Nghèo Đến Dự Đám Cưới Con Gái");
    expect(meta.ownerCopyApprovedAt).toBeUndefined();
  });

  it("AC-13 [YC-1] release chỉ còn thumbnail.jpg: vẫn dùng ảnh đó cho video có hồ sơ người kể", async () => {
    fixture.profile = { age: 68, gender: "female", topicGroup: LifeElderTopicGroup.InheritanceConflict };
    fixture.body = "Bà Lài lặng lẽ ngồi bên hiên. Năm nay bà 68 tuổi. Con trai bà đòi sổ đỏ.";
    fixture.storedAssets = { "thumbnail.jpg": 21 };

    await renderVideo(fixture.videoId);

    expect(completedWrites()).toHaveLength(1);
    expect(uploadedThumbs()).toEqual([]);
  });

  it("AC-7 [YC-1] ca âm: video chưa duyệt vẫn nhận tiêu đề, mô tả và ảnh mới", async () => {
    fixture.heldEdit = {};

    await renderVideo(fixture.videoId);

    expect(fixture.release).toHaveBeenCalledWith(fixture.videoId, true);
    expect(fixture.download).not.toHaveBeenCalled();
    const [{ meta }] = completedWrites();
    expect(meta.title).toBe("Người Cha Nghèo Đến Dự Đám Cưới Con Gái");
    expect(meta.ownerCopyApprovedAt).toBeUndefined();
  });
});

describe("META-GATE-HOLD nối dây render", () => {
  it("AC-5 metadata chưa đạt: held, lý do đứng đầu error, meta giữ danh sách lỗi", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["tags: thiếu"];

    await renderVideo(fixture.videoId);

    expect(completedWrites()).toEqual([expect.objectContaining({
      status: "held", error: expect.stringMatching(/^Metadata chưa đạt.*tags: thiếu/u),
      meta: expect.objectContaining({ metadataIssues: ["tags: thiếu"] }),
    })]);
  });

  it("AC-9 bản chưa đạt không được dùng lại ở lần dựng sau", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["tags: thiếu"];
    await renderVideo(fixture.videoId);
    fixture.metadataIssues = undefined;

    await renderVideo(fixture.videoId);

    expect(fixture.metaCalls).toBe(2);
    expect(completedWrites().at(-1)).not.toHaveProperty("meta.metadataIssues", ["tags: thiếu"]);
  });

  it("AC-9 lượt dựng dừng chờ hết lượt AI: lượt sau dùng lại đúng bản đã sinh", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["tags: thiếu"];
    fixture.compositor.mockRejectedValueOnce(new QuotaExhaustedError("hết lượt"));
    await expect(renderVideo(fixture.videoId)).rejects.toThrow("hết lượt");

    await renderVideo(fixture.videoId);

    expect(fixture.metaCalls).toBe(1);
  });

  it("AC-9 lượt dựng hỏng hẳn: lần dựng lại viết metadata mới", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["tags: thiếu"];
    fixture.compositor.mockRejectedValueOnce(new Error("Encoding failed"));
    await expect(renderVideo(fixture.videoId)).rejects.toThrow("Encoding failed");

    await renderVideo(fixture.videoId);

    expect(fixture.metaCalls).toBe(2);
  });

  it("AC-10 câu đạt in nguyên, câu trượt dùng chữ từ tiêu đề và meta ghi đúng chữ đã in", async () => {
    const passedCaption = "Con đóng cổng không nhìn cha";
    const rejectedCaption = "Vợ bán nhà đuổi chồng đi";
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["thumbnailTextConfront: sai"];
    fixture.captions = { thumbnailText: passedCaption, thumbnailTextConfront: rejectedCaption, passedCaptionFields: ["thumbnailText"] };

    await renderVideo(fixture.videoId);

    const [{ meta }] = completedWrites();
    expect(meta.thumbnailText).toBe(passedCaption);
    expect(meta.thumbnailTextConfront).not.toBe(rejectedCaption);
    expect(meta.thumbnailTextConfront).toContain("NGƯỜI CHA");
  });

  it("AC-1 chữ ảnh rỗng ở mọi phương án: vẫn dựng xong, giữ held và ghi chữ lấy từ tiêu đề", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["Ảnh B: Trường đang trống"];
    fixture.captions = { thumbnailText: "", thumbnailTextConfront: "", thumbnailTextReversal: "", passedCaptionFields: [] };

    await renderVideo(fixture.videoId);

    const [{ status, meta }] = completedWrites();
    expect(status).toBe("held");
    expect(meta.thumbnailText).toContain("NGƯỜI CHA");
    expect(meta.thumbnailTextReversal).toContain("NGƯỜI CHA");
  });

  it("AC-11 video đã có trên YouTube: không ghi đè metadata đang đăng bằng bản trượt", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.metadataIssues = ["title: sai"];

    await renderVideo(fixture.videoId);

    const writes = fixture.persist.mock.calls.map(([patch]) => patch).filter(patch => patch.meta?.title);
    expect(writes.length).toBeGreaterThan(0);
    for (const patch of writes) {
      expect(patch.meta.title).toBe("Bản cũ");
      expect(patch.meta).not.toHaveProperty("metadataIssues", ["title: sai"]);
    }
  });

  it("AC-9 đĩa cũ (cache Actions khôi phục) không thắng DB: ô tạm đã xoá thì viết mới", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["tags: thiếu"];
    fixture.compositor.mockRejectedValueOnce(new QuotaExhaustedError("hết lượt"));
    await expect(renderVideo(fixture.videoId)).rejects.toThrow("hết lượt");
    fixture.settings.clear();

    await renderVideo(fixture.videoId);

    expect(fixture.metaCalls).toBe(2);
  });

  it("AC-9 dọn ô tạm lỗi không đánh hỏng video đã dựng xong", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    fixture.metadataIssues = ["tags: thiếu"];
    fixture.deleteFails = true;

    await renderVideo(fixture.videoId);

    expect(fixture.persist).not.toHaveBeenCalledWith(expect.objectContaining({ status: "failed" }));
    expect(completedWrites()).toEqual([expect.objectContaining({ status: "held" })]);
  });

  it("AC-11 bản đang đăng giữ nguyên chữ nhưng ghi công theo bản dựng mới", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.metadataIssues = ["title: sai"];
    fixture.heldEdit = { description: "Lời dẫn đang đăng\n\nVideo nền Pixabay: Người cũ" };

    await renderVideo(fixture.videoId);

    const [{ meta }] = completedWrites();
    expect(meta.description).toBe(`Lời dẫn đang đăng\n\n${fixture.credit}`);
  });
});

describe("RENDER-PROGRESS nối dây render", () => {
  it("AC-2 [YC-1] radio truyền hook đoạn cho compositor", async () => {
    fixture.format = VisualFormat.RADIO;
    await renderVideo(fixture.videoId);

    expect(fixture.compositor).toHaveBeenCalledWith(expect.objectContaining({ hooks: expect.anything() }));
  });

  it("AC-6 [YC-1] dọn clip đầu lượt và sau khi trạng thái hoàn tất đã ghi", async () => {
    fixture.format = VisualFormat.RADIO;
    await renderVideo(fixture.videoId);

    expect(fixture.dropPreviews.mock.calls).toEqual([[fixture.videoId], [fixture.videoId]]);
    const [atStart, afterSave] = fixture.dropPreviews.mock.invocationCallOrder;
    const completed = fixture.persist.mock.calls.findIndex(([values]) => values && "durationSec" in values);
    expect(atStart).toBeLessThan(fixture.compositor.mock.invocationCallOrder[0]);
    expect(afterSave).toBeGreaterThan(fixture.persist.mock.invocationCallOrder[completed]);
  });

  it("AC-6 [YC-1] dựng lỗi thì giữ clip để xem", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.compositor.mockRejectedValue(new Error("hết bộ nhớ"));

    await expect(renderVideo(fixture.videoId)).rejects.toThrow("hết bộ nhớ");

    expect(fixture.dropPreviews).toHaveBeenCalledTimes(1);
  });

  /** Số giây lời đọc đã ghi vào tiến độ trước khi lượt dựng hỏng ở bước ảnh. */
  async function narrationBeforeImages() {
    fixture.assets.mockRejectedValue(new Error("ảnh hỏng"));
    await expect(renderVideo(fixture.videoId)).rejects.toThrow("ảnh hỏng");

    return fixture.persist.mock.calls.map(([values]) => values?.progress?.narrationSeconds).filter(Boolean);
  }

  it("AC-22 [YC-1] giọng máy: ghi số giây lời đọc trước bước ảnh", async () => {
    fixture.format = VisualFormat.RADIO;

    expect(await narrationBeforeImages()).toContain(3);
  });

  it("AC-22 [YC-1] bản thu chủ kênh: cũng ghi số giây lời đọc", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.youtubeId = null;
    vi.spyOn(ffmpegTools, "duration").mockResolvedValue(3);
    const content = assembleLifeTeaser(fixture.cues[0].text, fixture.cues[1].text, fixture.text);
    fixture.settings.set(recordedNarrationKey(fixture.videoId), {
      version: 1, textHash: narrationTextHash(content), audioAssetId: 88, seconds: 3, voice: "Mỹ Duyên", narrator: { gender: "female", age: 63 }, cues: fixture.cues,
    });

    expect(await narrationBeforeImages()).toContain(3);
    expect(fixture.voiceEngine).not.toHaveBeenCalled();
  });

  it("AC-6 [YC-1] lỗi sau khi trạng thái hoàn tất đã ghi vẫn dọn clip", async () => {
    fixture.format = VisualFormat.RADIO;
    fixture.compositor.mockReset();
    vi.mocked(notify).mockImplementation(async (message) => {
      if (message.includes("Video sẵn sàng")) throw new PublicationStateUnrecorded("đăng lỗi");

      return true;
    });

    await expect(renderVideo(fixture.videoId)).rejects.toThrow("đăng lỗi");

    expect(fixture.dropPreviews).toHaveBeenCalledTimes(2);
  });
});
