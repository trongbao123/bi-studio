import { ElderRewriteFailure } from "./life-elder-rewrite-failure";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { z } from "zod";
import type { Chapter, OpeningGateState, Series, Video } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import type { RoutedTextProvider } from "@/lib/ai/types";
import type { CrewRoleId } from "@/lib/crew/roster";
import { loadLifeMetadataChannel } from "@/lib/youtube";
import type { LifeMetadataChannel } from "./life-publication-meta";
import { channelProfile } from "@/lib/channel-profile";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { CrewJobHandle, CrewRecorder, type CrewDbClient } from "../../../pipeline/crew";
import { lifeMetaSchema, metaRequest } from "../../../pipeline/prompts";
import { auditLifePublication } from "../../../pipeline/life-publication-audit";
import { LIFE_CAPTION_FIELDS } from "./constants/life-publication.constant";
import { elderThumbnailCaptionIssues } from "../../../pipeline/life-thumb-overlay";
import { LifePublicationField } from "./enums/LifePublicationField.enum";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { lifeOpeningStyleFor } from "./life-rival-opening";
import { LIFE_ELDER_UNGRADED_GATE_STATUS, LIFE_ELDER_BODY_STAGE, LIFE_ELDER_MAX_PARTS, LIFE_ELDER_PREVIEW_WORDS, LIFE_ELDER_CHANNEL, LIFE_ELDER_AI_TIER, LIFE_ELDER_AI_JOBS, LIFE_ELDER_OUTLINE_ENDINGS } from "./constants/life-elder.constant";
import { combineOpeningGate, openingGateVerdict, polishOpening } from "./editor";
import { isLifeStory, lifeChapterPrompt, lifeOpeningCheck, LIFE_TARGET_WORDS } from "./life";
import { currentLifeWording, warnStaleLifePrompt } from "./life-wording";
import { LIFE_SCENE_OUTLINE_RULE } from "./constants/life-opening.constant";
import { lifeElderIssues, lifeElderProfileBlock, lifeElderRule, proposeLifeElderProfile, type LifeElderProfile, type LifeElderEvidenceInput } from "./life-elder";
import { draftLifeStoryBible } from "./life-architect";
import { lifeBibleSourceKey, lifeBibleText, type LifeStoryBible } from "./life-bible";
import { runLifeOutlineDoctorRounds, type LifeOutlineEnding } from "./life-outline-rounds";
import { lifeDoctorSettings, runScriptCriticRounds } from "./script-critic";
import { getLifeMetaPlaybook, lifeMetaPlaybookSchema, type LifeMetaPlaybook } from "./life-meta-playbook";
import { lifeDescriptionProblems, lifePublicTitleProblem } from "./life-publication-meta";
import { lifeTitleRule } from "./life-title";
import { lifePromiseOf, lockPromiseOutline } from "./life-promise";
import { bodyEventIssues } from "./life-teaser";
import { attachLifeTeaser } from "./life-teaser-step";
import { continuePrompt, dropRepeatedParagraphs, summaryPrompt, wordCount } from "./prompts";

/** Structured replanning keeps model prose separate from immutable source facts. */
const elderPlanSchema = z.object({ title: z.string().trim().min(1), outline: z.string().trim().min(1) });
/** Writer continuation and outline construction use the existing channel settings. */
const WRITER_MAX_OUTPUT_TOKENS = 16000;
/** At most three metadata proposals, each independently audited. */
const METADATA_ATTEMPTS = 3;
/** Preview is deliberately incomplete and can never become an approved full story. */
const PREVIEW_WARNING = "Bản nghe thử hai phút; chưa viết/chấm toàn bộ truyện.";

/** Generation source is a snapshot supplied by the caller, never a mutable active DB row. */
export interface GenerateLifeElderCandidateInput {
  /** Deadline shared by every metered request of this dispatch. */
  signal?: AbortSignal;
  /** Progress belongs to the current reservation only. */
  onProgress?: (progress: LifeElderGenerationProgress) => void;
  /** Original story snapshot. */
  chapter: Chapter;
  /** Original channel configuration. */
  series: Series;
  /** Original sibling publication identifiers, captured with the source. */
  videos?: readonly Pick<Video, "youtubeVideoId">[];
  /** Produce only the listening sample instead of a complete body. */
  preview?: boolean;
  /** Preview can inject a provider with usage writes disabled. */
  ai?: RoutedTextProvider;
  /** Private preview pack may supply a validated playbook before DB seeding. */
  playbook?: LifeMetaPlaybook;
  /** Configured publication channel, supplied locally by read-only preview. */
  channel?: LifeMetadataChannel;
}

/** Stage and latest grade actually observed by this candidate. */
export interface LifeElderGenerationProgress {
  /** Active generation step or routed AI job. */
  stage: string;
  /** Most recent actual grade, including one lower than the selected best grade. */
  lastDoctorScore: number | null;
}

/** Fully generated, nonpersisted story; only the queue owner can settle this candidate. */
export interface LifeElderCandidate {
  /** Narrator used by all later audio and image stages. */
  profile: LifeElderProfile;
  /** Final source-grounded public title. */
  title: string;
  /** Rewritten outline preserving an eligible source core. */
  outline: string;
  /** Freshly generated and graded story bible. */
  storyBible: LifeStoryBible;
  /** Edited body with the existing trailer flow attached. */
  content: string;
  /** Length target the story was rewritten to. */
  targetWords: number;
  /** Summary for the new story. */
  summary: string;
  /** Null means all full-story gates passed; preview always remains pending. */
  openingGate: OpeningGateState | null;
  /** Actual opening style returned by the trailer gate. */
  openingStyle: OpeningStyle;
  /** Source-audited description copy for preview. */
  description: string;
  /** Source-audited replacement captions for an unpublished chapter. */
  thumbnailCaptions?: Record<typeof LIFE_CAPTION_FIELDS[number], string>;
  /** Audible word count. */
  words: number;
  /** Editorial feedback for the owner reviewing the selected opening. */
  elderOpeningWarning?: string;
  /** Partial-preview or gate explanation. */
  warning: string | null;
  /** Exact outline grade belonging to the returned best bible, including incomplete preview attempts. */
  outlineDoctor: LifeElderOutlineDiagnostics;
}

/** Original grading evidence is retained without upgrading a round-limit result to passed. */
export interface LifeElderOutlineDiagnostics {
  /** Best actually graded score; never invented from an ungraded draft. */
  score: number | null;
  /** Every original grade in chronological order. */
  scoreHistory: number[];
  /** Actual completion reason from the existing Outline Doctor loop. */
  ending: LifeOutlineEnding;
}

/** Run existing Doctor rounds without writing crew jobs, including their completion handles. */
class CandidateRecorder extends CrewRecorder {
  /** A null job ID makes every completion method inert. */
  override async start(role: CrewRoleId): Promise<CrewJobHandle> {
    return new CrewJobHandle(unavailableCandidateDb, role, null);
  }
}

/** Recorder handles never access a client when their ID is null. */
function unavailableCandidateDb(): CrewDbClient {
  throw new Error("Candidate generation cannot persist crew jobs.");
}

/** Rewrite, edit, grade and package a source snapshot; no source/candidate is persisted here. */
export async function generateLifeElderCandidate(generation: GenerateLifeElderCandidateInput): Promise<LifeElderCandidate> {
  if (!isLifeStory(generation.series)) {
    throw new ElderRewriteFailure("Chỉ viết lại ngách tuổi già cho truyện đời.");
  }

  const attempt = observeGeneration(generation);
  try {
    return await produceElderCandidate({ generation, ai: attempt.ai, enterStage: attempt.enterStage });
  } catch (error) {
    generation.signal?.throwIfAborted();
    throw attempt.providerFailure ?? error;
  }
}

/** Keep transport errors safe for public logs, including errors handled internally by Doctor rounds. */
function observeGeneration(generation: GenerateLifeElderCandidateInput) {
  const provider = generation.ai ?? textProvider();
  let lastDoctorScore: number | null = null;
  let providerFailure: ElderRewriteFailure | undefined;

  function enterStage(stage: string, score = lastDoctorScore) {
    lastDoctorScore = score;
    generation.onProgress?.({ stage, lastDoctorScore });
    generation.signal?.throwIfAborted();
  }
  async function request<T>(job: string, run: () => Promise<T>): Promise<T> {
    enterStage(job);
    providerFailure = undefined;
    try {
      return await run();
    } catch (error) {
      const reason = error instanceof QuotaExhaustedError ? "Hết lượt AI" : "Yêu cầu AI thất bại";
      providerFailure = new ElderRewriteFailure(`${reason} (${job}).`);
      throw error;
    }
  }
  const ai: RoutedTextProvider = {
    name: provider.name,
    get lastModel() { return provider.lastModel; },
    generateText: input => request(input.job, () => provider.generateText({ ...input, signal: generation.signal, sensitivePrompt: true })),
    generateJson: input => request(input.job, () => provider.generateJson({ ...input, signal: generation.signal, sensitivePrompt: true })),
  };
  const attempt = { ai, enterStage, get providerFailure() { return providerFailure; } };

  return attempt;
}

/** Metered generation reports the exact stage and observed Doctor verdicts to its caller. */
interface ElderCandidateRun {
  /** Immutable source and caller settings. */
  generation: GenerateLifeElderCandidateInput;
  /** Sensitive routed requests bound to this attempt. */
  ai: RoutedTextProvider;
  /** Record an observed transition before continuing. */
  enterStage: (stage: string, score?: number | null) => void;
}

/** Apply each gate to the same reserved source and generated candidate. */
async function produceElderCandidate({ generation, ai, enterStage }: ElderCandidateRun): Promise<LifeElderCandidate> {
  enterStage("outline");
  const profile = proposeLifeElderProfile(generation.chapter);
  const targetWords = generation.preview ? LIFE_ELDER_PREVIEW_WORDS : LIFE_TARGET_WORDS;
  const series = { ...generation.series, targetWords };
  const plan = await replanElderSource({ input: generation, ai, profile });
  const chapter: Chapter = { ...generation.chapter, ...plan, content: "", summary: "", storyBible: null, elderProfile: profile, openingStyle: null, openingGate: null };
  const recorder = new CandidateRecorder();
  const ctx = { chapterId: chapter.id, seriesId: series.id };

  enterStage("story-architect");
  const drafted = await draftLifeStoryBible({ chapter, ai });

  enterStage(LIFE_ELDER_AI_JOBS.outlineDoctor);
  const outline = await runLifeOutlineDoctorRounds({ onGrade: score => enterStage(LIFE_ELDER_AI_JOBS.outlineDoctor, score), draft: drafted.draft, story: drafted.story, ai, recorder, ctx });
  if (outline.ending !== LIFE_ELDER_OUTLINE_ENDINGS.error) {
    enterStage(LIFE_ELDER_AI_JOBS.outlineDoctor, outline.scoreHistory.at(-1) ?? null);
  }
  const gradedPreview = generation.preview && outline.score !== null;
  const partialEnding = outline.ending === LIFE_ELDER_OUTLINE_ENDINGS.roundLimit || outline.ending === LIFE_ELDER_OUTLINE_ENDINGS.noFixableFindings;
  const canShowPartialOutline = gradedPreview && partialEnding;
  if (outline.ending !== LIFE_ELDER_OUTLINE_ENDINGS.passed && !canShowPartialOutline) {
    throw new ElderRewriteFailure(`Dàn ý tuổi già chưa đạt Doctor: ${outline.ending} (${outline.score ?? "chưa chấm"}).`);
  }

  const outlineDoctor = { score: outline.score, scoreHistory: [...outline.scoreHistory], ending: outline.ending };
  const previewWarning = `${PREVIEW_WARNING} Outline Doctor: ${outline.score ?? "chưa chấm"}/100; ${outline.ending}; lịch sử ${outline.scoreHistory.join(" → ")}.`;
  const storyBible: LifeStoryBible = { ...outline.bible, sourceKey: lifeBibleSourceKey(chapter.title, chapter.outline) };
  const withBible: Chapter = { ...chapter, storyBible };
  const bibleText = lifeBibleText(storyBible);
  const base = lifeChapterPrompt(series, withBible, undefined, bibleText);
  const body = await writeElderBody({ ai, base, targetWords, preview: Boolean(generation.preview) });
  const openingPolicy = { ...lifeOpeningCheck(), title: chapter.title, lint: bodyEventIssues, reviewRetainedOpening: true };
  const edited = await polishOpening(body, base, ai, openingPolicy);
  if (edited.warning) {
    throw new ElderRewriteFailure("Biên tập mở đầu tuổi già chưa đạt.", edited.warning);
  }

  enterStage(LIFE_ELDER_AI_JOBS.scriptDoctor);
  const graded = generation.preview ? { text: edited.content, gate: { status: "pending" as const, reason: previewWarning }, warning: previewWarning } : await runScriptCriticRounds({ onGrade: score => enterStage(LIFE_ELDER_AI_JOBS.scriptDoctor, score), ai, recorder, ctx, channel: LIFE_ELDER_CHANNEL, content: edited.content, ...lifeDoctorSettings(storyBible, [], profile, chapter.title) });
  if (!generation.preview && graded.gate?.status === LIFE_ELDER_UNGRADED_GATE_STATUS) {
    throw new ElderRewriteFailure(`Script Doctor tuổi già chưa đạt: ${graded.gate.status}.`, graded.gate.reason);
  }

  if (!generation.preview && wordCount(graded.text) < targetWords) {
    throw new ElderRewriteFailure("Bản sau biên tập Doctor chưa đủ độ dài truyện.");
  }

  enterStage(LIFE_ELDER_BODY_STAGE);
  assertElderBody({ profile, content: graded.text });
  const titled = { ...withBible, content: graded.text };
  const channelName = channelProfile(series.channel).youtubeTitle ?? series.title;

  enterStage("trailer");
  const attached = await attachLifeTeaser({ ai, content: graded.text, promise: lifePromiseOf(titled), narratorFirstPerson: false, requiredOpeningStyle: lifeOpeningStyleFor(titled.number), channelName });
  const teaserGate = openingGateVerdict({ warning: attached.warning, skipped: false });
  const openingGate = combineOpeningGate(graded.gate, teaserGate);

  if (!attached.openingStyle || attached.warning) {
    throw new ElderRewriteFailure("Trailer tuổi già chưa được chấp nhận.", attached.warning ?? "thiếu kiểu mở đã chấm");
  }

  const openingStyle = attached.openingStyle;

  enterStage(LIFE_ELDER_BODY_STAGE);
  assertElderBody({ profile, content: attached.content });
  enterStage("metadata");
  const metadata = await generateCandidateMetadata({ ai, input: generation, series, chapter: { ...withBible, content: attached.content } });
  const summary = generation.preview ? metadata.description : await ai.generateText({ ...summaryPrompt(titled, attached.content), job: LIFE_ELDER_AI_JOBS.summary, tier: "cheap" });
  const warning = attached.warning ?? graded.warning;
  const words = wordCount(attached.content);

  const publicationTitle = { planTitle: chapter.title, auditedTitle: metadata.title };
  const candidateBible = chapter.title === metadata.title ? storyBible : { ...storyBible, publicationTitle };

  return { profile, targetWords, title: metadata.title, thumbnailCaptions: metadata.thumbnailCaptions, outline: chapter.outline, storyBible: candidateBible, content: attached.content, summary, openingGate, openingStyle, description: metadata.description, words, warning, elderOpeningWarning: edited.finalReviewNote, outlineDoctor };
}

/** Source and fixed narrator profile for the replanning call. */
interface ReplanElderSourceInput {
  /** Immutable input snapshots. */
  input: GenerateLifeElderCandidateInput;
  /** Provider chosen once for this generation. */
  ai: RoutedTextProvider;
  /** Fixed narrator identity proposed from original source. */
  profile: LifeElderProfile;
}

/** Keep the original story only as source material; rewritten facts come from the returned outline. */
async function replanElderSource({ input, ai, profile }: ReplanElderSourceInput) {
  const context = lifeElderProfileBlock(profile);

  warnStaleLifePrompt(LifePromptKey.ElderRewritePrompt);
  const request = promptText(LifePromptKey.ElderRewritePrompt, { context, title: input.chapter.title, outline: input.chapter.outline });
  const prompt = `${currentLifeWording({ source: request, targetWords: LIFE_TARGET_WORDS })}\n\n${LIFE_SCENE_OUTLINE_RULE}`;
  const system = `${lifeElderRule()}\n${lifeTitleRule(true)}`;
  const planned = await ai.generateJson({ system, prompt, schema: elderPlanSchema, sensitivePrompt: true, job: LIFE_ELDER_AI_JOBS.outline, tier: LIFE_ELDER_AI_TIER, temperature: 0.8 });
  const plan = elderPlanSchema.parse(planned);
  const locked = lockPromiseOutline(plan);

  return { title: plan.title, outline: locked.outline };
}

/** Inputs for the existing part-writing contract. */
interface ElderBodyInput {
  /** AI provider for every part. */
  ai: RoutedTextProvider;
  /** Writer prompt including profile and graded bible. */
  base: { system: string; prompt: string };
  /** Bounded full-body or preview target. */
  targetWords: number;
  /** Preview writes one partial sample. */
  preview: boolean;
}

/** Continue with the existing final-part policy; reject bounded retries that never produce a full story. */
async function writeElderBody({ ai, base, targetWords, preview }: ElderBodyInput): Promise<string> {
  let content = await ai.generateText({ ...base, sensitivePrompt: true, job: LIFE_ELDER_AI_JOBS.writer, tier: LIFE_ELDER_AI_TIER, maxOutputTokens: WRITER_MAX_OUTPUT_TOKENS });
  if (preview) {
    return content;
  }

  for (let part = 1; part < LIFE_ELDER_MAX_PARTS && wordCount(content) < targetWords; part += 1) {
    const request = continuePrompt(base, content, targetWords, true);
    const written = await ai.generateText({ ...request, sensitivePrompt: true, job: LIFE_ELDER_AI_JOBS.writer, tier: LIFE_ELDER_AI_TIER, maxOutputTokens: WRITER_MAX_OUTPUT_TOKENS });
    const continuation = dropRepeatedParagraphs(content, written).trim();
    if (!continuation) {
      throw new ElderRewriteFailure("Writer không tạo thêm nội dung cho bản viết lại tuổi già.");
    }

    content = `${content}\n\n${continuation}`;
  }
  if (wordCount(content) < targetWords) {
    throw new ElderRewriteFailure("Bản viết lại chưa đủ độ dài trong giới hạn lượt Writer.");
  }

  return content;
}

/** Metadata generation reads the same measured playbook as normal publication. */
interface CandidateMetadataInput {
  /** Shared provider also used by independent audit. */
  ai: RoutedTextProvider;
  /** Original generation options. */
  input: GenerateLifeElderCandidateInput;
  /** Channel identity. */
  series: Series;
  /** Final graded source body. */
  chapter: Chapter;
}

/** Audit the actual selected title and description against the new body, never old metadata. */
async function generateCandidateMetadata({ ai, input, series, chapter }: CandidateMetadataInput) {
  const unpublished = input.videos && input.videos.length > 0 && input.videos.every(video => video.youtubeVideoId === null);
  const titleProblem = !unpublished && lifePublicTitleProblem({ title: chapter.title, story: chapter.content });
  if (titleProblem) {
    throw new ElderRewriteFailure("Tiêu đề đã khóa chưa đạt kiểm định.", titleProblem);
  }

  const playbook = input.playbook ? lifeMetaPlaybookSchema.parse(input.playbook) : await getLifeMetaPlaybook();
  const channel = input.channel ?? await loadLifeMetadataChannel(series.channel);
  const publication = { playbook, channel, publishedTitle: unpublished ? undefined : chapter.title };
  const request = metaRequest({ series, chapter, publication });
  const fullSchema = lifeMetaSchema(playbook, true);
  const copySchema = fullSchema.pick({ title: true, description: true, titleAlternatives: true, tags: true });
  const captionsSchema = fullSchema.pick({ thumbnailText: true, thumbnailTextConfront: true, thumbnailTextReversal: true });
  const schema = unpublished ? copySchema.extend(captionsSchema.shape) : copySchema;
  const fields = [LifePublicationField.Title, LifePublicationField.Description];
  if (unpublished) {
    fields.push(...LIFE_CAPTION_FIELDS);
  }
  const corrections: string[] = [];
  let previousCopy: string | undefined;
  for (let attempt = 0; attempt < METADATA_ATTEMPTS; attempt += 1) {
    const prompt = [request.prompt, previousCopy, JSON.stringify(corrections)].join("\n");
    const generated = await ai.generateJson({ ...request, prompt, schema, job: LIFE_ELDER_AI_JOBS.metadata, tier: LIFE_ELDER_AI_TIER, sensitivePrompt: true });
    const proposed = schema.parse(generated);
    const thumbnailCaptions = unpublished ? captionsSchema.parse(generated) : undefined;
    const title = unpublished ? proposed.title : chapter.title;
    const metadata = { ...proposed, ...thumbnailCaptions, title };
    const generatedTitleIssue = unpublished && lifePublicTitleProblem({ title, story: chapter.content });
    const descriptionIssues = unpublished ? lifeDescriptionProblems(metadata.description) : [];
    const captionIssues = Object.values(thumbnailCaptions ?? {}).flatMap(elderThumbnailCaptionIssues);
    const auditIssues = await auditLifePublication({ ai, story: chapter.content, draft: metadata, fields });
    const lockedTitleIssue = auditIssues.find(issue => issue.startsWith(`${LifePublicationField.Title}:`));
    if (!unpublished && lockedTitleIssue) {
      throw new ElderRewriteFailure("Kiểm định nguồn từ chối tiêu đề đã khóa.", lockedTitleIssue);
    }

    corrections.splice(0, corrections.length, ...auditIssues, ...captionIssues, ...descriptionIssues);
    if (generatedTitleIssue) {
      corrections.push(generatedTitleIssue);
    }
    if (!corrections.length) {
      return { title, description: metadata.description, thumbnailCaptions };
    }

    previousCopy = JSON.stringify(metadata);
  }

  throw new ElderRewriteFailure("Metadata tuổi già chưa đúng nguồn sau ba lượt kiểm định.", corrections.join(" "));
}

/** Final checks always read the generated body, including any Editor or trailer modifications. */
function assertElderBody(input: LifeElderEvidenceInput): void {
  const issues = lifeElderIssues(input);
  if (issues.length) {
    throw new ElderRewriteFailure(issues.join(" "));
  }
}
