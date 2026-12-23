import {
  BOARDS_BEFORE_POINT,
  BULLETIN_NAMES,
  FRAME_RATE,
  MATCHES_PER_CARD,
  OPENING_HEADLINES,
  SCENE_LABELS,
  SCENE_MAX_SECONDS,
  SCENE_SNAP_SECONDS,
  SCENE_TARGET_SECONDS,
  SEGMENT_KINDS,
  TABLE_ROWS_PER_CARD,
  TRANSFER_STATES,
} from "./constants/scene.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import type { PremierLeagueFixture } from "./fixtures";
import type { FootballNarrationSegment, FootballSceneStory, FootballScriptInput, SceneCue, SegmentTiming } from "./scene-input";
import { leagueTable, type TableRow } from "./scene-table";
import { bulletinDate, keyPoint, kickoffText, narrationSentences, withoutScores } from "./scene-text";

/** Một trận trên thẻ tỉ số hoặc lịch đấu. */
export interface SceneMatch {
  /** Đội chủ nhà theo FPL. */
  home: string;
  /** Đội khách theo FPL. */
  away: string;
  /** Bàn của chủ nhà; `null` khi chưa đá. */
  homeScore: number | null;
  /** Bàn của đội khách; `null` khi chưa đá. */
  awayScore: number | null;
  /** Giờ đá theo giờ VN. */
  when: string;
}

interface SceneContent {
  kind: FootballSceneKind;
  badge: string;
  title: string;
  body: string;
  note: string;
  matches: SceneMatch[];
  rows: TableRow[];
}

/** Một cảnh của video, đủ dữ liệu để vẽ. */
export interface FootballScene extends SceneContent {
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
  /** Số thứ tự cảnh trong đoạn, để đổi bố cục. */
  variant: number;
  /** Nhãn góc: tên bản tin và ngày. */
  stamp: string;
}

interface Part {
  start: number;
  end: number;
  text: string;
}

type SceneMaker = (part: Part) => SceneContent;

interface SegmentPlan {
  input: FootballScriptInput;
  segment: FootballNarrationSegment;
  parts: number;
}

interface Spoken extends SegmentTiming {
  sentences: string[];
}

interface SegmentRender {
  input: FootballScriptInput;
  segment: FootballNarrationSegment;
  timing: SegmentTiming;
  stamp: string;
}

interface ScenePosition {
  cycle: SceneMaker[];
  part: Part;
  variant: number;
  stamp: string;
}

interface Boards {
  cards: SceneContent[];
  title: string;
}

interface MatchBoards {
  matches: SceneMatch[];
  parts: number;
  kind: FootballSceneKind;
  badge: string;
  reserved?: number;
}

const EMPTY: Omit<SceneContent, "kind"> = { badge: "", title: "", body: "", note: "", matches: [], rows: [] };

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

function sentenceAt({ cues, sentences, start, end }: Spoken): string {
  const middle = (start + end) / 2;
  const cue = cues.find((candidate) => candidate.end > middle) ?? cues.at(-1);
  const words = cue?.text ?? "";
  const whole = sentences.find((sentence) => sentence.includes(words));

  return whole ?? words;
}

function splitTiming({ start, end, cues, sentences }: SegmentTiming & { sentences: string[] }): Part[] {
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

function toPart({ cues, sentences, start, end }: Spoken): Part {
  const text = sentenceAt({ cues, sentences, start, end });

  return { start, end, text };
}

function isUnofficial(story: FootballSceneStory): boolean {
  return story.transfer === TRANSFER_STATES.rumour || story.transfer === TRANSFER_STATES.unclear;
}

function rumourBadge(story: FootballSceneStory): string {
  return story.transfer === TRANSFER_STATES.rumour ? SCENE_LABELS.rumour : SCENE_LABELS.unclear;
}

function outletNote({ story, prefix }: { story: FootballSceneStory; prefix: string }): string {
  if (story.outlets.length === 0) {
    return "";
  }

  const names = story.outlets.join(", ");

  return `${prefix} ${names}`;
}

function headlineScene(story: FootballSceneStory): SceneContent {
  const title = withoutScores(story.headline);
  if (isUnofficial(story)) {
    const badge = rumourBadge(story);
    const note = outletNote({ story, prefix: SCENE_LABELS.accordingTo });

    return { ...EMPTY, kind: FootballSceneKind.RUMOUR, badge, title, note };
  }

  const badge = story.transfer === TRANSFER_STATES.done ? SCENE_LABELS.transfer : SCENE_LABELS.headline;
  const note = outletNote({ story, prefix: SCENE_LABELS.sources });

  return { ...EMPTY, kind: FootballSceneKind.HEADLINE, badge, title, note };
}

function pointMaker({ story, title }: { story?: FootballSceneStory; title: string }): SceneMaker {
  const unofficial = story ? isUnofficial(story) : false;
  const badge = story && unofficial ? rumourBadge(story) : SCENE_LABELS.point;
  const note = story && unofficial ? outletNote({ story, prefix: SCENE_LABELS.accordingTo }) : "";

  return (part) => {
    const body = keyPoint(part.text);

    return { ...EMPTY, kind: FootballSceneKind.POINT, badge, title, body, note };
  };
}

function storyCycle({ input, segment }: SegmentPlan): SceneMaker[] {
  const found = input.stories.find((story) => story.storyIds.some((id) => segment.storyIds.includes(id)));
  const headline = keyPoint(segment.text);
  const story = found ?? { storyIds: segment.storyIds, headline, outlets: [], transfer: "" };
  const lead = headlineScene(story);
  const point = pointMaker({ story, title: lead.title });

  const showLead = fixed(lead);

  return [showLead, point, point];
}

function fixed(scene: SceneContent): SceneMaker {
  return () => scene;
}

function openingCycle({ input }: SegmentPlan): SceneMaker[] {
  const title = BULLETIN_NAMES[input.edition];
  const body = withoutScores(input.title);
  const note = bulletinDate(input.date);
  const intro: SceneContent = { ...EMPTY, kind: FootballSceneKind.INTRO, title, body, note };
  const heaviest = input.stories.slice(0, OPENING_HEADLINES);
  const cards = heaviest.map(headlineScene);
  const teasers = cards.map(fixed);
  const fallback = pointMaker({ title });
  const rest = teasers.length ? teasers : [fallback];
  const showIntro = fixed(intro);

  return [showIntro, ...rest];
}

function chunked<T>({ items, size }: { items: T[]; size: number }): T[][] {
  const count = Math.ceil(items.length / size);

  const starts = Array.from(Array(count).keys(), (at) => at * size);

  return starts.map((from) => items.slice(from, from + size));
}

function boardCycle({ cards, title }: Boards): SceneMaker[] {
  const point = pointMaker({ title });
  if (cards.length === 0) {
    const lead: SceneContent = { ...EMPTY, kind: FootballSceneKind.HEADLINE, badge: SCENE_LABELS.headline, title };

    const showLead = fixed(lead);

    return [showLead, point, point];
  }

  const groups = chunked({ items: cards, size: BOARDS_BEFORE_POINT });
  const withPoint = (group: SceneContent[]) => {
    const shown = group.map(fixed);

    return [...shown, point];
  };

  return groups.flatMap(withPoint);
}

function matchCards({ matches, parts, kind, badge, reserved = 0 }: MatchBoards): SceneContent[] {
  const cycleLength = BOARDS_BEFORE_POINT + 1;
  const pointScenes = Math.floor(parts / cycleLength);
  const boardScenes = parts - pointScenes;
  const fewestCards = Math.ceil(matches.length / MATCHES_PER_CARD);
  const slots = Math.max(1, fewestCards, boardScenes - reserved);
  const wanted = Math.ceil(matches.length / slots);
  const size = Math.min(MATCHES_PER_CARD, Math.max(1, wanted));
  const groups = chunked({ items: matches, size });

  return groups.map((group) => ({ ...EMPTY, kind, badge, title: SCENE_LABELS.league, matches: group }));
}

function tableCards(season: PremierLeagueFixture[]): SceneContent[] {
  const rows = leagueTable(season) ?? [];
  const pages = chunked({ items: rows, size: TABLE_ROWS_PER_CARD });

  return pages.map((page) => ({
    ...EMPTY,
    kind: FootballSceneKind.TABLE,
    badge: SCENE_LABELS.table,
    title: SCENE_LABELS.league,
    note: SCENE_LABELS.tableSource,
    rows: page,
  }));
}

function playedMatch({ home, away, homeScore, awayScore, kickoff }: PremierLeagueFixture): SceneMatch {
  const when = kickoffText(kickoff);

  return { home, away, homeScore, awayScore, when };
}

function comingMatch({ home, away, kickoff }: PremierLeagueFixture): SceneMatch {
  const when = kickoffText(kickoff);

  return { home, away, homeScore: null, awayScore: null, when };
}

function resultsCycle({ input, parts }: SegmentPlan): SceneMaker[] {
  const matches = input.results.map(playedMatch);
  const season = input.fixtures ?? [];
  const table = matches.length ? tableCards(season) : [];
  const scores = matchCards({ matches, parts, kind: FootballSceneKind.SCORE, badge: SCENE_LABELS.results, reserved: table.length });
  const title = SCENE_LABELS.resultsHeading;

  return boardCycle({ cards: [...scores, ...table], title });
}

function fixturesCycle({ input, parts }: SegmentPlan): SceneMaker[] {
  const matches = input.upcoming.map(comingMatch);
  const cards = matchCards({ matches, parts, kind: FootballSceneKind.FIXTURES, badge: SCENE_LABELS.fixtures });
  const title = SCENE_LABELS.fixturesHeading;

  return boardCycle({ cards, title });
}

function closingCycle({ input }: SegmentPlan): SceneMaker[] {
  const note = bulletinDate(input.date);
  const outro: SceneContent = { ...EMPTY, kind: FootballSceneKind.OUTRO, title: SCENE_LABELS.outro, note };
  const title = BULLETIN_NAMES[input.edition];
  const point = pointMaker({ title });

  const showOutro = fixed(outro);

  return [showOutro, point];
}

const CYCLES: Readonly<Record<string, (plan: SegmentPlan) => SceneMaker[]>> = {
  [SEGMENT_KINDS.opening]: openingCycle,
  [SEGMENT_KINDS.story]: storyCycle,
  [SEGMENT_KINDS.results]: resultsCycle,
  [SEGMENT_KINDS.fixtures]: fixturesCycle,
  [SEGMENT_KINDS.closing]: closingCycle,
};

function stampOf({ edition, date }: FootballScriptInput): string {
  const [, month, day] = date.split("-");

  return `${BULLETIN_NAMES[edition]} · ${day}/${month}`;
}

/**
 * Chia video thành cảnh theo mốc giọng đọc.
 *
 * @remarks `timings[i]` là mốc của đoạn thứ `i` trong `spokenSegments(input.segments)`.
 * @throws Error khi số mốc không khớp số đoạn đọc
 */
export function planFootballScenes({ input, timings }: { input: FootballScriptInput; timings: SegmentTiming[] }): FootballScene[] {
  const segments = spokenSegments(input.segments);
  if (segments.length !== timings.length) {
    throw new Error(`Có ${segments.length} đoạn đọc nhưng ${timings.length} mốc giọng.`);
  }

  const stamp = stampOf(input);

  const perSegment = segments.map((segment, index) => segmentScenes({ input, segment, stamp, timing: timings[index] }));

  return perSegment.flat();
}

function segmentScenes({ input, segment, stamp, timing }: SegmentRender): FootballScene[] {
  const sentences = narrationSentences(segment.text);
  const parts = splitTiming({ ...timing, sentences });
  const cycleOf = CYCLES[segment.kind] ?? storyCycle;
  const cycle = cycleOf({ input, segment, parts: parts.length });

  return parts.map((part, variant) => sceneAt({ cycle, part, variant, stamp }));
}

function sceneAt({ cycle, part, variant, stamp }: ScenePosition): FootballScene {
  const make = cycle[variant % cycle.length];
  const content = make(part);
  const { start, end } = part;

  return { ...content, start, end, variant, stamp };
}
