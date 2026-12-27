import { assetUrl } from "@/lib/asset-url";
import { SectionState } from "@/lib/flow/enums/SectionState.enum";
import type { RenderSection, StepProgress, VideoProgress } from "@/lib/flow/progress";
import { clockVn } from "@/lib/home-schedule";
import { RENDER_IDLE_WARN_MINUTES } from "@/lib/studio/render-progress";
import { WEB_ARTIST_PENDING_MESSAGE } from "@/lib/web-artist/constants/web-artist.constant";
import { WebArtistItemStatus } from "@/lib/web-artist/enums/WebArtistItemStatus.enum";
import type { WebArtistItem } from "@/lib/web-artist/web-artist";
import { StripState } from "../timeline/enums/StripState.enum";
import { STRIP_STATE_BY_STEP_STATE } from "../timeline/step-strip";
import {
  BARE_LOG_TEXT, FACT_LABEL, FAILED_STATUS, HEADLINE, IMAGE_KINDS, MISSING_SECTIONS_NOTE, PHASE_CHIP, QUEUED_STATUS, RECENT_LOG_COUNT, RELEASE_IMAGE, RENDERING_STATUS,
  LOG_STEP_LABEL, SCENE_IMAGE_LABEL, STEP_LABEL,
} from "./constants/render-progress.constant";
import { RenderPhase } from "./enums/RenderPhase.enum";
import { SectionCellState } from "./enums/SectionCellState.enum";
import type { WorkbenchTone } from "./enums/WorkbenchTone.enum";

/** Dữ kiện mở màn tiến độ. */
export interface RenderProgressGate {
  /** `videos.status`. */
  status: string;
  /** Video dựng kiểu radio. */
  isRadio: boolean;
  /** Lượt này có hàng vẽ trên trình duyệt. */
  hasArtQueue: boolean;
  /** Còn bản xuất xem được. */
  hasExport: boolean;
}

/** Dữ liệu dựng màn tiến độ. */
export interface RenderProgressSource {
  /** Video. */
  videoId: number;
  /** `videos.status`. */
  status: string;
  /** Lần cuối máy ghi (ISO). */
  updatedAt: string;
  /** Bây giờ. */
  now: Date;
  /** Tiến độ đã chuẩn hoá. */
  progress: VideoProgress;
  /** File trên release. */
  assets: Readonly<Record<string, number>>;
  /** Hàng vẽ web. */
  webImages: readonly WebArtistItem[];
  /** Dấu chủ kênh duyệt. */
  approval: { approvedAt: string | null; isSuperseded: boolean };
  /** Lý do dựng lỗi. */
  failureText: string | null;
  /** `videos.error` của video đang xếp hàng. */
  holdReason: string | null;
}

/** Một ảnh của lượt dựng. */
export interface ProgressImage {
  /** Tên file, dùng làm khoá. */
  key: string;
  /** Tên cho chủ kênh. */
  label: string;
  /** Đường xem, null khi chưa vẽ. */
  url: string | null;
}

/** Một ô trong lưới đoạn. */
export interface SectionCell {
  /** Chỉ số đoạn, từ 0. */
  index: number;
  /** Trạng thái ô. */
  state: SectionCellState;
  /** Đường phát clip. */
  url: string | null;
  /** Giây bắt đầu, null khi chưa ghép. */
  start: number | null;
  /** Giây kết thúc, null khi chưa ghép. */
  end: number | null;
}

/** Một dòng trong "Các bước". */
export interface ProgressStep {
  /** Tên bước. */
  label: string;
  /** Trạng thái. */
  state: StripState;
  /** Câu dưới tên. */
  note: string;
  /** Thời gian đã đo, null khi không có số. */
  durationText: string | null;
}

/** Một số liệu dưới dòng lớn. */
export interface ProgressFact {
  /** Chữ trước số. */
  label: string;
  /** Số hoặc giờ. */
  value: string;
  /** Chữ sau số. */
  suffix?: string;
}

/** Toàn bộ nội dung màn tiến độ, dữ liệu thuần. */
export interface RenderProgressView {
  /** Pha. */
  phase: RenderPhase;
  /** Màu chip và dòng lớn. */
  tone: WorkbenchTone;
  /** Chữ chip. */
  chipText: string;
  /** Dòng lớn. */
  headline: string;
  /** Lý do dựng lỗi. */
  failureText: string | null;
  /** Lý do còn xếp hàng. */
  holdReason: string | null;
  /** Số liệu dưới dòng lớn. */
  facts: ProgressFact[];
  /** Số giây lời đọc của lượt này. */
  narrationSeconds: number | null;
  /** Ảnh của lượt. */
  images: ProgressImage[];
  /** Còn nền thumbnail chưa vẽ. */
  isThumbnailPending: boolean;
  /** Lưới đoạn, rỗng khi chưa ghi. */
  cells: SectionCell[];
  /** Sáu bước. */
  steps: ProgressStep[];
  /** Việc máy vừa làm, mới nhất trước. */
  log: { at: string; text: string }[];
  /** Câu báo máy im lặng. */
  idleText: string | null;
  /** Câu báo lượt cũ không ghi đoạn. */
  missingSectionsNote: string | null;
}

interface Reading {
  source: RenderProgressSource;
  phase: RenderPhase;
  drawn: number;
  currentNumber: number | null;
}

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MS_PER_MINUTE = SECONDS_PER_MINUTE * MS_PER_SECOND;
const SECONDS_PER_HOUR = 3600;
const PAD = 2;

/**
 * Trang có hiện màn tiến độ không.
 *
 * @param gate - Trạng thái video, kiểu dựng, hàng vẽ và bản cũ.
 * @returns Đúng khi radio đang dựng, xếp hàng có hàng vẽ, hoặc lỗi mà không còn bản cũ.
 */
export function showsRenderProgress({ status, isRadio, hasArtQueue, hasExport }: RenderProgressGate): boolean {
  if (!isRadio) return false;

  if (status === RENDERING_STATUS) return true;

  if (status === QUEUED_STATUS) return hasArtQueue;

  return status === FAILED_STATUS && !hasExport;
}

/**
 * Giờ:phút:giây của một vị trí trên video.
 *
 * @param totalSeconds - Số giây.
 * @returns "1:31:12" hoặc "19:00".
 */
export function positionText(totalSeconds: number): string {
  const rounded = Math.round(totalSeconds);
  const hours = Math.floor(rounded / SECONDS_PER_HOUR);
  const withinHour = rounded % SECONDS_PER_HOUR;
  const minutes = Math.floor(withinHour / SECONDS_PER_MINUTE);
  const seconds = String(rounded % SECONDS_PER_MINUTE).padStart(PAD, "0");
  const paddedMinutes = String(minutes).padStart(PAD, "0");
  const text = hours > 0 ? `${hours}:${paddedMinutes}:${seconds}` : `${minutes}:${seconds}`;

  return text;
}

function spanText(milliseconds: number): string {
  const wholeSeconds = Math.round(milliseconds / MS_PER_SECOND);
  const seconds = Math.max(0, wholeSeconds);
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = seconds % SECONDS_PER_MINUTE;
  const text = minutes === 0 ? `${seconds} giây` : `${minutes} phút ${rest} giây`;

  return text;
}

function minutesText({ from, to }: { from: string | undefined; to: string | number | undefined }): string | null {
  if (!from || to === undefined) return null;

  const end = typeof to === "number" ? to : Date.parse(to);
  const elapsed = end - Date.parse(from);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;

  const minutes = Math.round(elapsed / MS_PER_MINUTE);
  const text = minutes > 0 ? `${minutes} phút` : "dưới 1 phút";

  return text;
}

function clockOf(at: string | undefined): string | null {
  const time = at ? Date.parse(at) : Number.NaN;
  const clock = Number.isFinite(time) ? clockVn(new Date(time)) : null;

  return clock;
}

function rawState(step: StepProgress | undefined): StripState {
  return step ? STRIP_STATE_BY_STEP_STATE[step.state] : StripState.Wait;
}

function isStarted(step: StepProgress | undefined): step is StepProgress {
  return rawState(step) !== StripState.Wait;
}

function isFinished(step: StepProgress | undefined): boolean {
  return rawState(step) === StripState.Done;
}

function queuedPhase(webImages: readonly WebArtistItem[]): RenderPhase {
  if (webImages.length === 0) return RenderPhase.Queued;

  const isPending = webImages.some((item) => item.status !== WebArtistItemStatus.Done);

  return isPending ? RenderPhase.Waiting : RenderPhase.Drawn;
}

function phaseOf({ status, progress, webImages }: RenderProgressSource): RenderPhase {
  if (status === FAILED_STATUS) return RenderPhase.Failed;

  if (status === QUEUED_STATUS) return queuedPhase(webImages);

  return isStarted(progress.steps.video) ? RenderPhase.Composing : RenderPhase.Preparing;
}

function readingOf(source: RenderProgressSource): Reading {
  const items = source.progress.sections?.items ?? [];
  const doneSections = items.filter((item) => item.state === SectionState.Done).length;
  const unfinished = items.find((item) => item.state !== SectionState.Done);
  const total = source.progress.sections?.total ?? 0;
  const nextNumber = doneSections < total ? doneSections + 1 : null;
  const currentNumber = unfinished ? unfinished.i + 1 : nextNumber;
  const drawn = source.webImages.filter((item) => item.status === WebArtistItemStatus.Done).length;

  const phase = phaseOf(source);

  return { source, phase, drawn, currentNumber };
}

function preparingHeadline({ steps }: VideoProgress): string {
  const { tts, images } = steps;
  if (isFinished(images)) return HEADLINE.beforeCompose;

  const isDrawing = isStarted(images) || isFinished(tts);
  if (isDrawing) return HEADLINE.drawing;

  return isStarted(tts) ? HEADLINE.voice : HEADLINE.beforeVoice;
}

function composingHeadline({ source, currentNumber }: Reading): string {
  const { sections, steps } = source.progress;
  if (!sections) return isFinished(steps.video) ? HEADLINE.finishing : HEADLINE.beforeCompose;
  if (currentNumber === null) return `Đã ghép đủ ${sections.total}/${sections.total}, đang nối và kiểm tra`;

  return `Đang ghép đoạn ${currentNumber}/${sections.total}`;
}

function failedHeadline({ source, currentNumber }: Reading): string {
  const total = source.progress.sections?.total;

  return total && currentNumber !== null ? `Dựng dừng ở đoạn ${currentNumber}/${total}` : HEADLINE.failed;
}

const HEADLINE_BY_PHASE: Record<RenderPhase, (reading: Reading) => string> = {
  [RenderPhase.Waiting]: ({ drawn, source }) => `Chờ vẽ ảnh ${drawn}/${source.webImages.length}, cần bạn mở Chrome`,
  [RenderPhase.Drawn]: () => HEADLINE.drawn,
  [RenderPhase.Queued]: () => HEADLINE.queued,
  [RenderPhase.Preparing]: ({ source }) => preparingHeadline(source.progress),
  [RenderPhase.Composing]: composingHeadline,
  [RenderPhase.Failed]: failedHeadline,
};

function fact({ label, value, suffix }: { label: string; value: string | null; suffix?: string }): ProgressFact[] {
  return value === null ? [] : [{ label, value, suffix }];
}

function waitingFacts({ source }: Reading): ProgressFact[] {
  const startedAt = source.progress.steps.images?.startedAt;

  const since = clockOf(startedAt);
  const waited = minutesText({ from: startedAt, to: source.now.getTime() });
  const updated = clockOf(source.updatedAt);

  return [...fact({ label: FACT_LABEL.waitingSince, value: since }), ...fact({ label: FACT_LABEL.waited, value: waited }), ...fact({ label: FACT_LABEL.updated, value: updated })];
}

function averageSectionText(items: readonly RenderSection[]): string | null {
  const spans = items.flatMap(({ state, startedAt, finishedAt }) =>
    state === SectionState.Done && finishedAt ? [Date.parse(finishedAt) - Date.parse(startedAt)] : []);
  if (spans.length === 0) return null;

  return spanText(spans.reduce((total, span) => total + span, 0) / spans.length);
}

function composingFacts({ source }: Reading): ProgressFact[] {
  const since = source.now.getTime() - Date.parse(source.updatedAt);
  const ago = Number.isFinite(since) ? `${spanText(since)} trước` : null;

  const startedAt = clockOf(source.progress.steps.video?.startedAt);
  const average = averageSectionText(source.progress.sections?.items ?? []);
  const averageFact = fact({ label: FACT_LABEL.average, value: average, suffix: "mỗi đoạn đã xong" });

  return [...fact({ label: FACT_LABEL.composingSince, value: startedAt }), ...fact({ label: FACT_LABEL.updated, value: ago }), ...averageFact];
}

function failedFacts({ source }: Reading): ProgressFact[] {
  const video = source.progress.steps.video;

  const startedAt = clockOf(video?.startedAt);
  const failedAt = clockOf(video?.finishedAt ?? source.updatedAt);

  return [...fact({ label: FACT_LABEL.composingSince, value: startedAt }), ...fact({ label: FACT_LABEL.failedAt, value: failedAt })];
}

function queuedFacts({ source }: Reading): ProgressFact[] {
  const updated = clockOf(source.updatedAt);

  return fact({ label: FACT_LABEL.updated, value: updated });
}

const FACTS_BY_PHASE: Record<RenderPhase, (reading: Reading) => ProgressFact[]> = {
  [RenderPhase.Waiting]: waitingFacts,
  [RenderPhase.Drawn]: queuedFacts,
  [RenderPhase.Queued]: queuedFacts,
  [RenderPhase.Preparing]: queuedFacts,
  [RenderPhase.Composing]: composingFacts,
  [RenderPhase.Failed]: failedFacts,
};

function stateOf({ step, phase }: { step: StepProgress | undefined; phase: RenderPhase }): StripState {
  const stored = rawState(step);
  const isCutShort = stored === StripState.Run && phase === RenderPhase.Failed;

  return isCutShort ? StripState.Error : stored;
}

function storyStep({ source, phase }: Reading): ProgressStep {
  const { agent, tts, images, video } = source.progress.steps;
  const isPassed = isStarted(tts) || isStarted(images) || isStarted(video);
  const state = isPassed ? StripState.Done : stateOf({ step: agent, phase });
  const note = state === StripState.Done ? "Xong" : "";
  const writingSince = agent?.startedAt;
  const voiceSince = tts?.startedAt;
  const durationText = minutesText({ from: writingSince, to: voiceSince });

  return { label: STEP_LABEL.story, state, note, durationText };
}

function voiceStep({ source, phase }: Reading): ProgressStep {
  const tts = source.progress.steps.tts;
  const state = stateOf({ step: tts, phase });
  const seconds = source.progress.narrationSeconds;
  const length = seconds ? ` · dài ${positionText(seconds)}` : "";
  const note = state === StripState.Done ? `Xong${length}` : "";
  const end = state === StripState.Run ? source.now.getTime() : tts?.finishedAt;

  const since = tts?.startedAt;
  const durationText = minutesText({ from: since, to: end });

  return { label: STEP_LABEL.voice, state, note, durationText };
}

function earliest({ first, second }: { first: string | undefined; second: string | undefined }): string | undefined {
  if (!first || !second) return first ?? second;

  return Date.parse(first) < Date.parse(second) ? first : second;
}

function imageCountText({ source, drawn }: Reading): string {
  const total = source.webImages.length;

  return total ? ` · ${drawn}/${total} ảnh` : "";
}

function imagesStep(reading: Reading): ProgressStep {
  const { source, phase } = reading;
  const { images, video } = source.progress.steps;
  const label = STEP_LABEL.images;
  if (phase === RenderPhase.Waiting) {
    const note = `Chờ bạn${imageCountText(reading)}`;

    const since = images?.startedAt;
    const until = source.now.getTime();
    const durationText = minutesText({ from: since, to: until });

    return { label, state: StripState.Run, note, durationText };
  }

  const isPassed = isStarted(video);
  const state = isPassed ? StripState.Done : stateOf({ step: images, phase });
  const note = state === StripState.Done ? `Xong${imageCountText(reading)}` : "";
  const running = state === StripState.Run ? source.now.getTime() : images?.finishedAt;
  const drawnAt = images?.finishedAt;
  const since = images?.startedAt;
  const end = isPassed ? earliest({ first: drawnAt, second: video.startedAt }) : running;
  const durationText = minutesText({ from: since, to: end });

  return { label, state, note, durationText };
}

function videoNote({ state, reading: { source, currentNumber } }: { state: StripState; reading: Reading }): string {
  const total = source.progress.sections?.total;
  if (!total || currentNumber === null) return state === StripState.Done ? "Xong" : "";

  const place = `${currentNumber}/${total}`;
  if (state === StripState.Error) return `Lỗi ở đoạn ${place}`;

  return state === StripState.Run ? `Đang làm đoạn ${place}` : "";
}

function videoStep(reading: Reading): ProgressStep {
  const { source, phase } = reading;
  const video = source.progress.steps.video;
  const isHeld = phase === RenderPhase.Waiting || phase === RenderPhase.Drawn;
  const state = isHeld ? StripState.Wait : stateOf({ step: video, phase });
  const stoppedAt = phase === RenderPhase.Failed ? video?.finishedAt ?? source.updatedAt : video?.finishedAt;
  const end = state === StripState.Run ? source.now.getTime() : stoppedAt;
  const since = video?.startedAt;
  const measured = minutesText({ from: since, to: end });
  const durationText = isHeld ? null : measured;
  const note = videoNote({ state, reading });

  return { label: STEP_LABEL.video, state, note, durationText };
}

function stepsOf(reading: Reading): ProgressStep[] {
  const { source, phase } = reading;
  const isReviewing = phase === RenderPhase.Composing && isFinished(source.progress.steps.video);
  const reviewState = isReviewing ? StripState.Run : StripState.Wait;

  return [
    storyStep(reading), voiceStep(reading), imagesStep(reading), videoStep(reading),
    { label: STEP_LABEL.check, state: reviewState, note: "", durationText: null },
    { label: STEP_LABEL.publish, state: StripState.Wait, note: "", durationText: null },
  ];
}

function kindOf(file: string) {
  return IMAGE_KINDS.find(({ pattern }) => pattern.test(file));
}

function queuedImage({ videoId, item: { file, status, assetId } }: { videoId: number; item: WebArtistItem }): ProgressImage {
  const isDrawn = status === WebArtistItemStatus.Done && assetId !== undefined;
  const url = isDrawn ? assetUrl(videoId, file, assetId) : null;

  return { key: file, label: kindOf(file)?.label ?? SCENE_IMAGE_LABEL, url };
}

function imagesOf({ videoId, webImages, assets }: RenderProgressSource): ProgressImage[] {
  if (webImages.length) return webImages.map((item) => queuedImage({ videoId, item }));

  const stored = Object.keys(assets).filter((file) => RELEASE_IMAGE.test(file));
  const images = stored.map((file) => ({ key: file, label: kindOf(file)?.label ?? SCENE_IMAGE_LABEL, url: assetUrl(videoId, file, assets[file]) }));

  return images;
}

function isThumbnailPending({ approval, assets, webImages }: RenderProgressSource): boolean {
  const isApproved = Boolean(approval.approvedAt) && !approval.isSuperseded && Boolean(assets["thumbnail.jpg"]);
  if (isApproved) return false;

  return webImages.some((item) => item.status !== WebArtistItemStatus.Done && Boolean(kindOf(item.file)?.isThumbnail));
}

function cellState({ section, phase }: { section: RenderSection; phase: RenderPhase }): SectionCellState {
  if (section.state === SectionState.Error) return SectionCellState.Error;
  if (section.state === SectionState.Run) return phase === RenderPhase.Failed ? SectionCellState.Error : SectionCellState.Run;

  return section.file && section.assetId ? SectionCellState.Viewable : SectionCellState.Done;
}

function cellOf({ reading: { source, phase }, index }: { reading: Reading; index: number }): SectionCell {
  const section = source.progress.sections?.items.find((item) => item.i === index);
  if (!section) return { index, state: SectionCellState.Todo, url: null, start: null, end: null };

  const state = cellState({ section, phase });
  const file = state === SectionCellState.Viewable ? section.file : undefined;
  const url = file ? assetUrl(source.videoId, file, section.assetId) : null;

  return { index, state, url, start: section.start, end: section.end };
}

function logText({ id, text }: { id: string; text: string }): string {
  const label = LOG_STEP_LABEL[id];
  const isBare = BARE_LOG_TEXT.includes(text);
  const needsLabel = isBare && Boolean(label);
  const named = needsLabel ? `${label}: ${text.toLocaleLowerCase("vi-VN")}` : text;

  return named;
}

function logOf({ steps }: VideoProgress): RenderProgressView["log"] {
  const entries = Object.entries(steps).flatMap(([id, step]) => step.log.map(({ at, text }) => ({ at, text: logText({ id, text }) })));
  const sorted = entries.toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const newest = sorted.slice(0, RECENT_LOG_COUNT);

  return newest.map(({ at, text }) => ({ at: clockOf(at) ?? "", text }));
}

function idleTextOf({ status, updatedAt, now }: RenderProgressSource): string | null {
  const silent = now.getTime() - Date.parse(updatedAt);
  const isSilent = status === RENDERING_STATUS && silent > RENDER_IDLE_WARN_MINUTES * MS_PER_MINUTE;

  const text = isSilent ? `Máy im lặng từ ${clockOf(updatedAt)}` : null;

  return text;
}

function missingNoteOf({ steps, sections, narrationSeconds }: VideoProgress): string | null {
  const videoState = rawState(steps.video);
  const isEnded = videoState === StripState.Done || videoState === StripState.Error;
  const isOldRun = isEnded && !sections && !narrationSeconds;

  return isOldRun ? MISSING_SECTIONS_NOTE : null;
}

function holdReasonOf({ status, holdReason }: RenderProgressSource): string | null {
  const isExplained = status === QUEUED_STATUS && holdReason !== null && !holdReason.startsWith(WEB_ARTIST_PENDING_MESSAGE);

  return isExplained ? holdReason : null;
}

/**
 * Dựng toàn bộ nội dung màn tiến độ từ dữ liệu đã đọc; chỉ nêu số có đo.
 *
 * @param source - Video, tiến độ, hàng vẽ, file release và giờ hiện tại.
 * @returns View thuần truyền được sang client.
 */
export function describeRenderProgress(source: RenderProgressSource): RenderProgressView {
  const reading = readingOf(source);
  const { phase } = reading;
  const chip = PHASE_CHIP[phase];
  const total = source.progress.sections?.total ?? 0;
  const cells = Array.from({ length: total }, (_, index) => cellOf({ reading, index }));

  return {
    phase, tone: chip.tone, chipText: chip.text,
    headline: HEADLINE_BY_PHASE[phase](reading),
    failureText: source.failureText,
    holdReason: holdReasonOf(source),
    facts: FACTS_BY_PHASE[phase](reading),
    narrationSeconds: source.progress.narrationSeconds ?? null,
    images: imagesOf(source),
    isThumbnailPending: isThumbnailPending(source),
    cells,
    steps: stepsOf(reading),
    log: logOf(source.progress),
    idleText: idleTextOf(source),
    missingSectionsNote: missingNoteOf(source.progress),
  };
}
