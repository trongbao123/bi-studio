import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Chapter, Series } from "@/db/schema";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { auditLifePublication } from "../../../pipeline/life-publication-audit";
import { attachLifeTeaser } from "./life-teaser-step";
import { currentLifeBible, lifeBibleSourceKey } from "./life-bible";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { runScriptCriticRounds } from "./script-critic";
import { runLifeOutlineDoctorRounds } from "./life-outline-rounds";
import { LIFE_SCENE_OUTLINE_RULE } from "./constants/life-opening.constant";
import { generateLifeElderCandidate } from "./life-elder-candidate";
import { polishOpening } from "./editor";
import { bodyEventIssues } from "./life-teaser";

/** Synthetic story source establishes all narrator facts independently of metadata. */
const BODY = "Tôi là bà Mai, 68 tuổi. Con dâu tôi đòi lấy sổ đỏ căn nhà. Tôi giữ 200 triệu đồng dưỡng già và quyết định tự sống.";
/** Synthetic opening has identity and assets, but no opening event. */
const QUIET_BODY = "Tôi là bà Mai, 68 tuổi. Con dâu tôi sống ở cạnh nhà. Tôi có sổ đỏ căn nhà và 200 triệu đồng dưỡng già.";
/** Title locked before Architect reads the story. */
const LOCKED_TITLE = "68 Tuổi, Con Dâu Đòi Nhà, Tôi Giữ Sổ Đỏ";
/** Minimal synthetic bible sufficient for prompt serialization. */
const BIBLE = { characters: [], relationships: [], timeline: [], facts: ["Nguồn thử"], whoKnowsWhat: [], secrets: [], clues: [], twists: [], acts: [] };

vi.mock("@/db", () => ({ db: () => { throw new Error("Candidate attempted DB access"); } }));
vi.mock("./life-architect", () => ({ draftLifeStoryBible: vi.fn(async () => ({ draft: {}, story: {} })) }));
vi.mock("./life-outline-rounds", () => ({ runLifeOutlineDoctorRounds: vi.fn(async () => ({ bible: BIBLE, score: 95, scoreHistory: [95], ending: "passed" })) }));
vi.mock("./life-meta-playbook", () => ({ getLifeMetaPlaybook: vi.fn(async () => ({})), lifeMetaPlaybookSchema: { parse: (value: unknown) => value } }));
vi.mock("./editor", async importOriginal => ({ ...await importOriginal<object>(), polishOpening: vi.fn(async (content: string) => ({ content, warning: null })) }));
vi.mock("../../../pipeline/prompts", () => ({
  metaRequest: vi.fn(() => ({ system: "synthetic metadata", prompt: "synthetic request" })),
  lifeMetaSchema: () => z.object({ title: z.string(), description: z.string(), titleAlternatives: z.array(z.string()), tags: z.array(z.string()), thumbnailText: z.string(), thumbnailTextConfront: z.string(), thumbnailTextReversal: z.string() }),
}));
vi.mock("../../../pipeline/life-publication-audit", () => ({ auditLifePublication: vi.fn(async () => []) }));
vi.mock("./life-teaser-step", () => ({ attachLifeTeaser: vi.fn() }));
vi.mock("./script-critic", async importOriginal => ({ ...await importOriginal<object>(), runScriptCriticRounds: vi.fn() }));

/** Create provider outputs for the planner, Writer and metadata; no real calls. */
function provider(): RoutedTextProvider {
  return {
    name: "synthetic",
    generateText: vi.fn().mockResolvedValue(BODY),
    generateJson: vi.fn().mockResolvedValueOnce({ title: LOCKED_TITLE, outline: "Lời hứa: Con dâu đòi nhà." }).mockResolvedValue({ title: "Tiêu đề metadata khác", description: "Bà Mai giữ sổ đỏ khi con dâu đòi nhà.", titleAlternatives: [], tags: [] }),
  } as unknown as RoutedTextProvider;
}

/** AI accepts both drafts, forcing the machine lint to request bounded opening repairs. */
function openingProvider(repair: string): RoutedTextProvider {
  const ai = provider();
  vi.mocked(ai.generateText).mockImplementation(async request => request.job === "writer" ? QUIET_BODY : repair);
  vi.mocked(ai.generateJson).mockImplementation(async request => {
    if (request.job === "outline") {
      return { title: LOCKED_TITLE, outline: "Lời hứa: Con dâu đòi nhà." } as never;
    }
    if (request.job === "opening-grader") {
      return { pass: true, failed: [], note: "synthetic accepted" } as never;
    }

    return { title: LOCKED_TITLE, description: "Bà Mai giữ sổ đỏ.", titleAlternatives: [], tags: [] } as never;
  });

  return ai;
}

/** Original snapshots must remain unchanged while generating a preview. */
const CHAPTER = { id: 11, number: 4, title: "Con dâu đòi nhà", outline: "Mẹ giữ sổ đỏ", content: "Bản cũ" } as Chapter;
/** Synthetic channel configuration. */
const SERIES = { id: 3, channel: "chuyen-doi", genre: "Chuyện đời", title: "Kênh giả", bible: "Định hướng", style: "", targetWords: 11000 } as Series;

beforeEach(() => {
  installPromptPack(buildFixturePack());
  vi.mocked(polishOpening).mockReset();
  vi.mocked(polishOpening).mockImplementation(async content => ({ content, warning: null }));
  vi.mocked(runLifeOutlineDoctorRounds).mockReset();
  vi.mocked(runLifeOutlineDoctorRounds).mockResolvedValue({ bible: BIBLE as never, score: 95, scoreHistory: [95], ending: "passed" });
  vi.mocked(attachLifeTeaser).mockReset();
  vi.mocked(attachLifeTeaser).mockImplementation(async ({ content }) => ({ content, openingStyle: OpeningStyle.TRAILER, warning: null }));
  vi.mocked(auditLifePublication).mockClear();
});

describe("LIFE-ELDER-AUDIENCE generated evidence provenance", () => {
  it("AC-2 Editor repairs missing body event before trailer even when AI initially accepts it", async () => {
    installPromptPack({ ...buildFixturePack(), "life.teaser_conflict_terms": { list: ["đòi"] }, "life.teaser_turn_terms": { list: ["bỗng"] } });
    const editor = await vi.importActual<typeof import("./editor")>("./editor");
    vi.mocked(polishOpening).mockImplementation(editor.polishOpening);
    const ai = openingProvider(BODY);
    const candidate = await generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai, channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } });
    expect(candidate.elderOpeningWarning).toBe("synthetic accepted");
    expect(bodyEventIssues(QUIET_BODY).length).toBeGreaterThan(0);
    expect(bodyEventIssues(candidate.content)).toEqual([]);
    expect(attachLifeTeaser).toHaveBeenCalledWith(expect.objectContaining({ content: BODY }));
    const repairs = vi.mocked(ai.generateText).mock.calls.filter(([request]) => request.job === "hook");
    expect(repairs).toHaveLength(1);
    expect(repairs[0][0].prompt).toContain("[life.teaser_issue_body_event]");
  });

  it.each([true, false])("AC-2 independently grades the retained repair and carries the final note (pass=%s)", async pass => {
    installPromptPack({ ...buildFixturePack(), "life.teaser_conflict_terms": { list: ["đòi"] } });
    const editor = await vi.importActual<typeof import("./editor")>("./editor");
    vi.mocked(polishOpening).mockImplementation(editor.polishOpening);
    const ai = openingProvider(BODY);
    const lastRepair = BODY + " Bản sửa sau.";
    vi.mocked(ai.generateText).mockResolvedValueOnce(QUIET_BODY).mockResolvedValueOnce(BODY).mockResolvedValueOnce(lastRepair);
    const note = "Nhận xét riêng trên bản giữ.";
    const answers = vi.mocked(ai.generateJson);
    answers.mockReset().mockResolvedValue({ title: LOCKED_TITLE, description: BODY, tags: [], titleAlternatives: [] });
    answers.mockResolvedValueOnce({ title: LOCKED_TITLE, outline: "Con dâu đòi nhà." })
      .mockResolvedValueOnce({ pass: false, failed: [0, 1], note: "draft" })
      .mockResolvedValueOnce({ pass: false, failed: [0], note: "best" })
      .mockResolvedValueOnce({ pass: false, failed: [1, 2], note: "last" })
      .mockResolvedValueOnce({ pass, failed: pass ? [] : [0], note });
    const pending = generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai, channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } });
    if (pass) {
      await expect(pending).resolves.toMatchObject({ elderOpeningWarning: note, content: BODY });
    } else {
      await expect(pending).rejects.toThrow(note);
      expect(attachLifeTeaser).not.toHaveBeenCalled();
    }

    const grades = answers.mock.calls.filter(([request]) => request.job === "opening-grader");
    expect(grades).toHaveLength(4);
    expect(grades[3][0].prompt).toEqual(grades[1][0].prompt);
    expect(grades[3][0].prompt).not.toEqual(grades[2][0].prompt);
  });

  it("AC-2 Editor stops after existing bounded repairs and rejects body before trailer if event is still absent", async () => {
    installPromptPack({ ...buildFixturePack(), "life.teaser_conflict_terms": { list: ["đòi"] }, "life.teaser_turn_terms": { list: ["bỗng"] } });
    const editor = await vi.importActual<typeof import("./editor")>("./editor");
    vi.mocked(polishOpening).mockImplementation(editor.polishOpening);
    const ai = openingProvider(QUIET_BODY);
    await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai })).rejects.toThrow("Biên tập mở đầu tuổi già chưa đạt");
    expect(attachLifeTeaser).not.toHaveBeenCalled();
    const repairs = vi.mocked(ai.generateText).mock.calls.filter(([request]) => request.job === "hook");
    expect(repairs).toHaveLength(2);
  });

  it("AC-2/9 keeps the Architect's locked title and audits actual chosen copy instead of rebinding old bible evidence", async () => {
    const candidate = await generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai: provider(), channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } });
    expect(candidate.title).toBe(LOCKED_TITLE);
    expect(candidate.outline).not.toContain("[life.elder_profile]");
    expect(candidate.storyBible.sourceKey).toBe(lifeBibleSourceKey(LOCKED_TITLE, candidate.outline));
    expect(auditLifePublication).toHaveBeenCalledWith(expect.objectContaining({ story: BODY, draft: expect.objectContaining({ title: LOCKED_TITLE }) }));
    expect(candidate.openingGate?.status).toBe("pending");
    expect(CHAPTER.content).toBe("Bản cũ");
  });

  it("AC-2 refuses an unaccepted teaser rather than inventing its style", async () => {
    vi.mocked(attachLifeTeaser).mockResolvedValue({ content: BODY, warning: null });
    await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai: provider(), channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } })).rejects.toThrow("thiếu kiểu mở");
  });

  it("AC-2 rechecks original narrator facts after the trailer Editor changes body text", async () => {
    vi.mocked(attachLifeTeaser).mockResolvedValue({ content: BODY.replace("68 tuổi", "41 tuổi"), openingStyle: OpeningStyle.TRAILER, warning: null });
    await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai: provider(), channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } })).rejects.toThrow("Tuổi người kể");
  });

  it("AC-8 full rewrite cannot succeed with an ungraded pending Script Doctor verdict", async () => {
    const ai = provider();
    vi.mocked(ai.generateText).mockResolvedValue(BODY.repeat(1000));
    vi.mocked(runScriptCriticRounds).mockResolvedValue({ text: BODY, gate: { status: "pending", reason: "synthetic ungraded verdict" }, warning: null });
    await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, ai })).rejects.toThrow("Script Doctor tuổi già chưa đạt");
    expect(attachLifeTeaser).not.toHaveBeenCalled();
  });

  it("AC-8 keeps a below-threshold Script Doctor draft for owner review with the blocked reason", async () => {
    const ai = provider();
    vi.mocked(ai.generateText).mockResolvedValue(BODY.repeat(1000));
    vi.mocked(runScriptCriticRounds).mockResolvedValue({ text: BODY.repeat(1000), gate: { status: "blocked", reason: "Script Doctor chấm 79/100 (dưới 80)" }, warning: null });
    const candidate = await generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, ai, channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } });
    expect(candidate.openingGate).toEqual({ status: "blocked", reason: "Script Doctor chấm 79/100 (dưới 80)" });
  });

  it("AC-9 preview can show the graded best outline at round limit without claiming acceptance", async () => {
    vi.mocked(runLifeOutlineDoctorRounds).mockResolvedValue({ bible: BIBLE as never, score: 82, scoreHistory: [79, 82, 80, 81], ending: "round-limit" });
    const candidate = await generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai: provider(), channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } });
    expect(candidate.outlineDoctor).toEqual({ score: 82, scoreHistory: [79, 82, 80, 81], ending: "round-limit" });
    expect(candidate.openingGate?.status).toBe("pending");
    expect(candidate.warning).toContain("82/100");
    expect(candidate.warning).toContain("round-limit");
  });

  it("AC-8 production still rejects an 82-point outline at round limit", async () => {
    vi.mocked(runLifeOutlineDoctorRounds).mockResolvedValue({ bible: BIBLE as never, score: 82, scoreHistory: [82], ending: "round-limit" });
    await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, ai: provider() })).rejects.toThrow("Dàn ý tuổi già chưa đạt Doctor");
  });

  it("AC-9 preview cannot turn a missing grade or provider failure into an accepted sample", async () => {
    vi.mocked(runLifeOutlineDoctorRounds).mockResolvedValue({ bible: BIBLE as never, score: null, scoreHistory: [], ending: "error" });
    await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai: provider() })).rejects.toThrow("Dàn ý tuổi già chưa đạt Doctor");
  });
});

it("AC-1 reports the last actual outline grade even when an earlier grade was higher", async () => {
  const progress = vi.fn();
  vi.mocked(runLifeOutlineDoctorRounds).mockResolvedValue({ bible: BIBLE as never, score: 81, scoreHistory: [81, 74], ending: "round-limit" });
  await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, ai: provider(), onProgress: progress })).rejects.toThrow("round-limit");
  expect(progress).toHaveBeenLastCalledWith({ stage: "outline-doctor", lastDoctorScore: 74 });
});

it("AC-1 a rejected locked title stops metadata retries against the identical story and title", async () => {
  vi.mocked(auditLifePublication).mockResolvedValueOnce(["title: synthetic source mismatch"]);
  const ai = provider();
  await expect(generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, videos: [{ youtubeVideoId: null }, { youtubeVideoId: "published" }], preview: true, ai, channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } })).rejects.toThrow(/tiêu đề/i);
  expect(vi.mocked(ai.generateJson).mock.calls.filter(([request]) => request.job === "seo")).toHaveLength(1);
});

it("retries unpublished SEO copy and returns the audited title and fresh thumbnail captions", async () => {
  const ai = provider();
  const title = "68 Tuổi, Tôi Giữ Sổ Đỏ";
  const captions = { thumbnailText: "GIỮ SỔ", thumbnailTextConfront: "CON ĐÒI NHÀ", thumbnailTextReversal: "MẸ TỰ SỐNG" };
  const proposed = { title, description: BODY, tags: [], titleAlternatives: [], ...captions };
  vi.mocked(ai.generateJson)
    .mockResolvedValueOnce({ ...proposed, title: "68 Tuổi, Tôi Bán Nhà" })
    .mockResolvedValueOnce({ ...proposed, description: "Xem https://example.com" })
    .mockResolvedValue(proposed);
  vi.mocked(auditLifePublication).mockResolvedValueOnce(["title: sửa theo thân truyện"]);
  const candidate = await generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, videos: [{ youtubeVideoId: null }, { youtubeVideoId: null }], preview: true, ai, channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } });
  expect(candidate.title).toBe(title);
  expect(candidate.thumbnailCaptions).toEqual(captions);
  expect(auditLifePublication).toHaveBeenLastCalledWith(expect.objectContaining({ draft: expect.objectContaining({ title, ...captions }) }));
  const seoCalls = vi.mocked(ai.generateJson).mock.calls.filter(([request]) => request.job === "seo");
  expect(seoCalls).toHaveLength(3);
  expect(seoCalls[2][0].prompt).toContain("link");
  expect(seoCalls[1][0].prompt).toContain("68 Tuổi, Tôi Bán Nhà");
  expect(seoCalls[1][0].prompt).toContain("sửa theo thân truyện");
  expect(currentLifeBible(candidate)).toBe(candidate.storyBible);
  expect(candidate.storyBible.sourceKey).toBe(lifeBibleSourceKey(LOCKED_TITLE, candidate.outline));
});

describe("AC-5 AC-6 tuổi già dàn ý và viết dùng cùng mục tiêu", () => {
  it("lượt dàn ý nhận độ dài mới và luật hồi 1, bản trả về mang mục tiêu đó", async () => {
    installPromptPack({ ...buildFixturePack(), "life.elder_rewrite_prompt": { t: "{{context}} {{title}} {{outline}} khoảng 25.000 từ, khoảng 2 giờ." } });
    const ai = provider();

    await generateLifeElderCandidate({ chapter: CHAPTER, series: SERIES, preview: true, ai, channel: { name: "Kênh thử", url: "https://www.youtube.com/@synthetic" } }).catch(() => undefined);

    const { prompt } = vi.mocked(ai.generateJson).mock.calls[0][0];
    expect(prompt).toContain("khoảng 17.000 từ, khoảng 90 phút");
    expect(prompt).toContain(LIFE_SCENE_OUTLINE_RULE);
  });
});
