import {
  BULLETIN_NAMES,
  CHAPTER_MIN_SEGMENT_SECONDS,
  CHAPTER_SECONDS,
  FRAME_RATE,
  SCENE_LABELS,
  SCENE_SNAP_SECONDS,
  SCENE_TARGET_SECONDS,
  SEGMENT_KINDS,
} from "./constants/scene.constant";
import { DEFAULT_THEME, REGION_LABELS, REGION_THEMES } from "./constants/team-kits.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { sceneBeats, sentenceBeats, type Beat } from "./scene-beats";
import { fixtureMakers, resultMakers } from "./scene-boards";
import { emptyContent, type SceneContent, type SceneMaker, type SegmentPart } from "./scene-content";
import { spokenContent } from "./scene-billing";
import { sceneFacts, teamsNamed } from "./scene-facts";
import { illustrateScenes } from "./scene-illustrations";
import type { FootballNarrationSegment, FootballScriptInput, SceneCue, SegmentTiming } from "./scene-input";
import { openingMakers, plainView, storyMakers, type SegmentPlan } from "./scene-makers";
import { knownPairs, statedPairs } from "./scene-meetings";
import { pictureContent } from "./scene-story";
import { clauseUnits, resolveNicknames } from "./scene-teams";
import { bulletinDate, narrationSentences } from "./scene-text";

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

function hasData(text: string): boolean {
  const { figure, rank, date, quote, teams } = sceneFacts(text);
  const facts = [figure?.team, rank?.team, date, quote, teams.at(0)];

  return facts.some((fact) => fact !== undefined);
}

function splitLong({ start, end, text, cues }: SegmentPart & { cues: SceneCue[] }): SegmentPart[] {
  const seconds = end - start;
  const count = Math.max(1, Math.ceil(seconds / SCENE_TARGET_SECONDS));
  const step = seconds / count;
  const inner = Array.from({ length: count - 1 }, (_item, at) => {
    const target = start + (at + 1) * step;

    return cutPoint({ target, cues });
  });
  const marks = [start, ...inner, end].map(onFrame);
  const ends = marks.slice(1);

  return ends.map((to, at) => ({ text, start: marks[at], end: to }));
}

function spokenParts({ start, end, cues, sentences }: Spoken): SegmentPart[] {
  const spoken = sentenceBeats({ sentences, cues, start, end });
  const beats: Beat[] = spoken.map((beat) => ({ ...beat, hasData: hasData(beat.text) }));
  const scenes = sceneBeats(beats);

  return scenes.flatMap((scene) => splitLong({ ...scene, cues }));
}

function fixed(scene: SceneContent): SceneMaker {
  return () => scene;
}

function cycled(makers: SceneMaker[]): (at: number) => SceneMaker {
  return (at) => makers[at % makers.length];
}

function resultScenes({ input, segment, parts }: SegmentPlan): (at: number) => SceneMaker {
  const view = plainView({ title: SCENE_LABELS.resultsHeading, text: segment.text });
  const makers = resultMakers({ input, parts: parts.length, view });

  return cycled(makers);
}

function fixtureScenes({ input, segment, parts }: SegmentPlan): (at: number) => SceneMaker {
  const view = plainView({ title: SCENE_LABELS.fixturesHeading, text: segment.text });
  const makers = fixtureMakers({ input, parts: parts.length, view });

  return cycled(makers);
}

function closingScenes({ input, segment, parts }: SegmentPlan): (at: number) => SceneMaker {
  const title = BULLETIN_NAMES[input.edition];
  const view = plainView({ title, text: segment.text });
  const picture = pictureContent({ ...view, title: "" });
  const base = emptyContent({ kind: FootballSceneKind.OUTRO, theme: view.theme });
  const note = bulletinDate(input.date);
  const outro = fixed({ ...base, title: SCENE_LABELS.outro, note });
  const fixtureShirts = { ...emptyContent({ kind: FootballSceneKind.SHIRTS, theme: view.theme }), badge: SCENE_LABELS.fixtures };
  const shirtsFor = (text: string) => fixed({ ...fixtureShirts, art: { teams: teamsNamed(text), dashed: false } });

  return (at) => {
    if (at === parts.length - 1) {
      return outro;
    }

    const { text } = parts[at];

    return statedPairs(text).length > 0 ? shirtsFor(text) : picture;
  };
}

const PLANS: Readonly<Record<string, (plan: SegmentPlan) => (at: number) => SceneMaker>> = {
  [SEGMENT_KINDS.opening]: openingMakers,
  [SEGMENT_KINDS.story]: storyMakers,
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
  const shown = shownKinds(content);

  return { ...planned, scenes: [...planned.scenes, scene], history: [...planned.history, ...shown] };
}

function shownKinds({ art, kind }: SceneContent): FootballSceneKind[] {
  return art.icon ? [art.icon, kind] : [kind];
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
  const sentences = narrationSentences(segment.text).flatMap(clauseUnits);
  const timed = spokenParts({ ...opened.timing, sentences });
  const parts = timed.map((part) => ({ ...part, text: resolveNicknames({ text: part.text, context: segment.text }) }));
  const planOf = PLANS[segment.kind] ?? storyMakers;
  const makerAt = planOf({ input, segment, parts });
  const known = knownPairs(input);
  const contents: SceneContent[] = [];
  let { history } = opened.planned;
  for (const [at, part] of parts.entries()) {
    const make = makerAt(at);
    const drawn = make({ part, history });
    const content = spokenContent({ content: drawn, text: part.text, known });
    contents.push(content);
    history = [...history, ...shownKinds(content)];
  }

  const { storyIds } = segment;
  const illustrated = illustrateScenes({ contents, storyIds, illustrations: input.illustrations });
  let { planned } = opened;
  for (const [at, content] of illustrated.entries()) {
    planned = withScene({ planned, content, part: parts[at], stamp });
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
