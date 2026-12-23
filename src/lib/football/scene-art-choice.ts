import { GRAVE_KINDS, NEUTRAL_KINDS } from "./constants/scene-facts.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import type { SceneDate, SceneFacts, SceneFigure, SceneRank, TransferMove } from "./scene-facts";
import { isShowableFigure } from "./scene-figures";

const RECENT_SCENES = 8;
const REPEAT_COST = 100;
const NEUTRAL_COST = 1000;
const MAX_SHIRTS = 2;

/** Dữ liệu vẽ hình của một cảnh; chỉ chứa thứ lời đoạn hoặc tít đã nêu. */
export interface SceneArt {
  /** Hình đi kèm tít, khi cảnh là cảnh tít hay mở đầu. */
  icon?: FootballSceneKind;
  /** Mã đội vẽ áo. */
  teams: string[];
  /** Đội bị rời. */
  from?: string;
  /** Đội đến hoặc đội muốn có. */
  to?: string;
  /** Chưa chính thức: đường bay nét đứt. */
  dashed: boolean;
  /** Con số chính. */
  figure?: SceneFigure;
  /** Ngày trên tờ lịch. */
  date?: SceneDate;
  /** Đổi thứ hạng. */
  rank?: SceneRank;
  /** Câu trích ngắn. */
  quote?: string;
}

/** Ngữ cảnh để chọn hình cho một khúc lời đọc. */
export interface ArtContext {
  /** Điều khúc đang đọc nêu. */
  spoken: SceneFacts;
  /** Điều cả đoạn và tít nêu. */
  story: SceneFacts;
  /** Hướng chuyển nhượng trong khúc đang đọc; chỉ có ở tin chuyển nhượng. */
  spokenMove: TransferMove | null;
  /** Hướng chuyển nhượng của cả đoạn. */
  storyMove: TransferMove | null;
  /** Tin chưa chính thức. */
  unofficial: boolean;
  /** Tin đau buồn. */
  grave: boolean;
}

/** Kiểu hình được chọn cùng dữ liệu vẽ. */
export interface ArtChoice {
  /** Kiểu hình. */
  kind: FootballSceneKind;
  /** Dữ liệu vẽ. */
  art: SceneArt;
}

function shirtsOf({ teams, dashed }: { teams: string[]; dashed: boolean }): ArtChoice[] {
  if (teams.length === 0) {
    return [];
  }

  const art = { teams: teams.slice(0, MAX_SHIRTS), dashed };

  return [{ kind: FootballSceneKind.SHIRTS, art }];
}

function transferOf({ move, dashed }: { move: TransferMove | null; dashed: boolean }): ArtChoice[] {
  if (!move) {
    return [];
  }

  const art = { teams: [], from: move.from, to: move.to, dashed };

  return [{ kind: FootballSceneKind.TRANSFER, art }];
}

function figureChoices({ spoken, unofficial }: ArtContext): ArtChoice[] {
  const { figure } = spoken;
  if (!figure || !isShowableFigure(figure)) {
    return [];
  }

  const teams = figure.team ? [figure.team] : [];

  return [{ kind: FootballSceneKind.NUMBER, art: { teams, figure, dashed: unofficial } }];
}

function rankChoices({ spoken, unofficial }: ArtContext): ArtChoice[] {
  const { rank } = spoken;
  if (!rank?.team) {
    return [];
  }

  return [{ kind: FootballSceneKind.RANK, art: { teams: [rank.team], rank, dashed: unofficial } }];
}

function dataChoices(context: ArtContext): ArtChoice[] {
  const { quote, date } = context.spoken;
  const base = { teams: [], dashed: context.unofficial };
  const quoted: ArtChoice[] = quote ? [{ kind: FootballSceneKind.QUOTE, art: { ...base, quote } }] : [];
  const ranked = rankChoices(context);
  const counted = figureChoices(context);
  const dated: ArtChoice[] = date ? [{ kind: FootballSceneKind.CALENDAR, art: { ...base, date } }] : [];

  return [...quoted, ...ranked, ...counted, ...dated];
}

function statedNumber(context: ArtContext): ArtChoice | undefined {
  if (context.grave) {
    return undefined;
  }

  const ranked = rankChoices(context);
  const counted = figureChoices(context).filter((choice) => choice.art.teams.length > 0);

  return [...ranked, ...counted].at(0);
}

function topicChoices({ facts, context }: { facts: SceneFacts; context: ArtContext }): ArtChoice[] {
  const teams = facts.teams.length ? facts.teams : context.story.teams;
  const art = { teams: teams.slice(0, MAX_SHIRTS), dashed: context.unofficial };

  return facts.topics.map((kind) => ({ kind, art }));
}

/** Hình dùng được cho khúc này, hình bám sát câu đang đọc đứng trước, hình trung tính đứng cuối. */
export function artCandidates(context: ArtContext): ArtChoice[] {
  const { spoken, story, spokenMove, storyMove, unofficial, grave } = context;
  const neutral = NEUTRAL_KINDS.map((kind) => ({ kind, art: { teams: [], dashed: unofficial } }));
  const all = [
    ...transferOf({ move: spokenMove, dashed: unofficial }),
    ...dataChoices(context),
    ...topicChoices({ facts: spoken, context }),
    ...shirtsOf({ teams: spoken.teams, dashed: unofficial }),
    ...topicChoices({ facts: story, context }),
    ...shirtsOf({ teams: story.teams, dashed: unofficial }),
    ...transferOf({ move: storyMove, dashed: unofficial }),
    ...neutral,
  ];
  const sober = all.filter((choice) => GRAVE_KINDS.includes(choice.kind));
  const allowed = grave ? sober : all;

  return allowed;
}

function costOf({ choice, rank, recent }: { choice: ArtChoice; rank: number; recent: FootballSceneKind[] }): number {
  const repeats = recent.filter((kind) => kind === choice.kind).length;
  const neutral = NEUTRAL_KINDS.includes(choice.kind) ? NEUTRAL_COST : 0;
  const stale = recent.indexOf(choice.kind) >= 0 ? REPEAT_COST : 0;

  return rank + neutral + stale + repeats * REPEAT_COST;
}

/**
 * Chọn hình cho một khúc: khác cảnh ngay trước, ưu tiên kiểu lâu chưa dùng, rồi tới độ bám câu đọc.
 *
 * @remarks Thuần và tất định: cùng kịch bản cho cùng hình khi chạy lại.
 */
export function chooseArt({ context, history }: { context: ArtContext; history: FootballSceneKind[] }): ArtChoice {
  const stated = statedNumber(context);
  if (stated) {
    return stated;
  }

  const previous = history.at(-1);
  const recent = history.slice(-RECENT_SCENES);
  const candidates = artCandidates(context);
  const solid = candidates.filter((choice) => !NEUTRAL_KINDS.includes(choice.kind));
  const usable = solid.length ? solid : candidates;
  const different = usable.filter((choice) => choice.kind !== previous);
  const pool = different.length ? different : usable;
  const priced = pool.map((choice, rank) => ({ choice, cost: costOf({ choice, rank, recent }) }));
  const [best] = priced.toSorted((left, right) => left.cost - right.cost);

  return best.choice;
}
