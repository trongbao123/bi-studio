import {
  BULLETIN_NAMES,
  CHAPTER_MIN_SEGMENT_SECONDS,
  CHAPTER_SECONDS,
  FRAME_RATE,
  OPENING_HEADLINES,
  SCENE_LABELS,
  SCENE_MAX_SECONDS,
  SCENE_SNAP_SECONDS,
  SCENE_TARGET_SECONDS,
  SEGMENT_KINDS,
} from "./constants/scene.constant";
import { DEFAULT_THEME, REGION_LABELS, REGION_THEMES } from "./constants/team-kits.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { fixtureMakers, resultMakers } from "./scene-boards";
import { emptyContent, type SceneContent, type SceneMaker, type SegmentPart } from "./scene-content";
import type { FootballNarrationSegment, FootballSceneStory, FootballScriptInput, SceneCue, SegmentTiming } from "./scene-input";
import { fallbackStory, headlineContent, pictureContent, storyView, type StoryView } from "./scene-story";
import { bulletinDate, narrationSentences, withoutScores } from "./scene-text";

export type { SceneContent, SceneMatch } from "./scene-content";

/** Một cảnh của video, đủ dữ liệu để vẽ. */
export interface FootballScene extends SceneContent {
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
  /** Số thứ tự cảnh trong video, để đổi bố cục. */
  variant: number;
  /** Nhãn góc: tên bản tin và ngày. */
  stamp: string;
}

interface Spoken extends SegmentTiming {
  sentences: string[];
}

interface SegmentPlan {
  input: FootballScriptInput;
  segment: FootballNarrationSegment;
  parts: number;
}

interface Planned {
  scenes: FootballScene[];
  history: FootballSceneKind[];
  region?: string;
}

interface SegmentRender {
  input: FootballScriptInput;
  segment: FootballNarrationSegment;
  timing: SegmentTiming;
  stamp: string;
  planned: Planned;
}

/** Các đoạn được đọc thành tiếng; tiêu đề và đoạn rỗng bị bỏ. */
export function spokenSegments(segments: FootballNarrationSegment[]): FootballNarrationSegment[] {
  return segments.filter((segment) => segment.kind !== SEGMENT_KINDS.title && segment.text.trim() !== "");
}

const onFrame = (seconds: number) => Math.round(seconds * FRAME_RATE) / FRAME_RATE;

function cutPoint({ target, cues }: { target: number; cues: SceneCue[] }): number {
  const ends = cues.map((cue) => cue.end);
  const near = ends.filter((end) => Math.abs(end - target) <= SCENE_SNAP_SECONDS);
  const [closest] = near.toSorted((left, right) => Math.abs(left - target) - Math.abs(right - target));

  return closest ?? target;
}

function toPart({ cues, sentences, start, end }: Spoken): SegmentPart {
  const heard = cues.filter((cue) => cue.end > start && cue.start < end);
  const words = heard.map((cue) => cue.text);
  const whole = sentences.filter((sentence) => words.some((word) => sentence.includes(word)));
  const spoken = whole.length ? whole : words;
  const text = spoken.join(" ");

  return { start, end, text };
}

function splitTiming({ start, end, cues, sentences }: Spoken): SegmentPart[] {
  const seconds = end - start;
  const count = seconds <= SCENE_MAX_SECONDS ? 1 : Math.ceil(seconds / SCENE_TARGET_SECONDS);
  const step = seconds / count;
  const inner = Array.from({ length: count - 1 }, (_item, at) => {
    const target = start + (at + 1) * step;

    return cutPoint({ target, cues });
  });
  const marks = [start, ...inner, end].map(onFrame);
  const ends = marks.slice(1);
  const spoken = ends.map((to, at) => toPart({ cues, sentences, start: marks[at], end: to }));

  return spoken;
}

function fixed(scene: SceneContent): SceneMaker {
  return () => scene;
}

function cycled(makers: SceneMaker[]): (at: number) => SceneMaker {
  return (at) => makers[at % makers.length];
}

function storiesOf({ input, segment }: SegmentPlan): FootballSceneStory {
  const found = input.stories.find((story) => story.storyIds.some((id) => segment.storyIds.includes(id)));
  const { storyIds, text } = segment;

  return found ?? fallbackStory({ storyIds, text });
}

function plainView({ title, text }: { title: string; text: string }): StoryView {
  const story = { storyIds: [], headline: title, outlets: [], transfer: "" };
  const view = storyView({ story, text });

  return { ...view, badge: SCENE_LABELS.news, theme: DEFAULT_THEME };
}

function storyScenes(plan: SegmentPlan): (at: number) => SceneMaker {
  const story = storiesOf(plan);
  const view = storyView({ story, text: plan.segment.text });
  const lead = headlineContent(view);
  const picture = pictureContent(view);

  return (at) => (at === 0 ? lead : picture);
}

function introContent({ input, view }: { input: FootballScriptInput; view: StoryView }): SceneMaker {
  const title = BULLETIN_NAMES[input.edition];
  const body = withoutScores(input.title);
  const note = bulletinDate(input.date);
  const lead = headlineContent(view);

  return (request) => {
    const { art } = lead(request);
    const base = emptyContent({ kind: FootballSceneKind.INTRO, theme: view.theme });

    return { ...base, art, title, body, note };
  };
}

function openingScenes({ input, segment }: SegmentPlan): (at: number) => SceneMaker {
  const heaviest = input.stories.slice(0, OPENING_HEADLINES);
  const views = heaviest.map((story) => storyView({ story, text: story.headline }));
  const spoken = plainView({ title: BULLETIN_NAMES[input.edition], text: segment.text });
  const top = views.at(0) ?? spoken;
  const intro = introContent({ input, view: top });
  const teasers = views.flatMap((view) => [headlineContent(view), pictureContent(view)]);
  const filler = pictureContent(spoken);
  const rest = teasers.length ? teasers : [filler];
  const after = cycled(rest);

  return (at) => (at === 0 ? intro : after(at - 1));
}

function resultScenes({ input, segment, parts }: SegmentPlan): (at: number) => SceneMaker {
  const view = plainView({ title: SCENE_LABELS.resultsHeading, text: segment.text });
  const makers = resultMakers({ input, parts, view });

  return cycled(makers);
}

function fixtureScenes({ input, segment, parts }: SegmentPlan): (at: number) => SceneMaker {
  const view = plainView({ title: SCENE_LABELS.fixturesHeading, text: segment.text });
  const makers = fixtureMakers({ input, parts, view });

  return cycled(makers);
}

function closingScenes({ input, segment, parts }: SegmentPlan): (at: number) => SceneMaker {
  const title = BULLETIN_NAMES[input.edition];
  const view = plainView({ title, text: segment.text });
  const picture = pictureContent({ ...view, title: "" });
  const base = emptyContent({ kind: FootballSceneKind.OUTRO, theme: view.theme });
  const note = bulletinDate(input.date);
  const outro = fixed({ ...base, title: SCENE_LABELS.outro, note });

  return (at) => (at === parts - 1 ? outro : picture);
}

const PLANS: Readonly<Record<string, (plan: SegmentPlan) => (at: number) => SceneMaker>> = {
  [SEGMENT_KINDS.opening]: openingScenes,
  [SEGMENT_KINDS.story]: storyScenes,
  [SEGMENT_KINDS.results]: resultScenes,
  [SEGMENT_KINDS.fixtures]: fixtureScenes,
  [SEGMENT_KINDS.closing]: closingScenes,
};

function stampOf({ edition, date }: FootballScriptInput): string {
  const [, month, day] = date.split("-");

  return `${BULLETIN_NAMES[edition]} · ${day}/${month}`;
}

function chapterContent(region: string): SceneContent {
  const theme = REGION_THEMES[region] ?? DEFAULT_THEME;
  const base = emptyContent({ kind: FootballSceneKind.CHAPTER, theme });
  const body = REGION_LABELS[region] ?? SCENE_LABELS.news;

  return { ...base, body };
}

function regionOf({ input, segment }: { input: FootballScriptInput; segment: FootballNarrationSegment }): string | undefined {
  if (segment.kind !== SEGMENT_KINDS.story) {
    return undefined;
  }

  const found = input.stories.find((story) => story.storyIds.some((id) => segment.storyIds.includes(id)));

  return found?.region;
}

function withScene({ planned, content, part, stamp }: { planned: Planned; content: SceneContent; part: SegmentPart; stamp: string }): Planned {
  const { start, end } = part;
  const variant = planned.scenes.length;
  const scene = { ...content, start, end, variant, stamp };
  const { icon } = content.art;
  const shown = icon ? [icon, content.kind] : [content.kind];

  return { ...planned, scenes: [...planned.scenes, scene], history: [...planned.history, ...shown] };
}

function withChapter({ input, segment, timing, stamp, planned }: SegmentRender): { planned: Planned; timing: SegmentTiming } {
  const region = regionOf({ input, segment });
  const tooShort = timing.end - timing.start < CHAPTER_MIN_SEGMENT_SECONDS;
  const same = region === planned.region;
  const skipped = same || tooShort;
  if (!region || skipped) {
    const current = region ?? planned.region;

    return { planned: { ...planned, region: current }, timing };
  }

  const end = onFrame(timing.start + CHAPTER_SECONDS);
  const part = { start: onFrame(timing.start), end, text: "" };
  const content = chapterContent(region);
  const opened = withScene({ planned, content, part, stamp });

  return { planned: { ...opened, region }, timing: { ...timing, start: end } };
}

function withSegment(render: SegmentRender): Planned {
  const { input, segment, stamp } = render;
  const opened = withChapter(render);
  const sentences = narrationSentences(segment.text);
  const parts = splitTiming({ ...opened.timing, sentences });
  const planOf = PLANS[segment.kind] ?? storyScenes;
  const makerAt = planOf({ input, segment, parts: parts.length });
  let { planned } = opened;
  for (const [at, part] of parts.entries()) {
    const make = makerAt(at);
    const content = make({ part, history: planned.history });
    planned = withScene({ planned, content, part, stamp });
  }

  return planned;
}

/**
 * Chia video thành cảnh theo mốc giọng đọc và chọn hình cho từng cảnh.
 *
 * @remarks `timings[i]` là mốc của đoạn thứ `i` trong `spokenSegments(input.segments)`. Thuần và tất định.
 * @throws Error khi số mốc không khớp số đoạn đọc
 */
export function planFootballScenes({ input, timings }: { input: FootballScriptInput; timings: SegmentTiming[] }): FootballScene[] {
  const segments = spokenSegments(input.segments);
  if (segments.length !== timings.length) {
    throw new Error(`Có ${segments.length} đoạn đọc nhưng ${timings.length} mốc giọng.`);
  }

  const stamp = stampOf(input);
  let planned: Planned = { scenes: [], history: [] };
  for (const [index, segment] of segments.entries()) {
    planned = withSegment({ input, segment, stamp, planned, timing: timings[index] });
  }

  return planned.scenes;
}
