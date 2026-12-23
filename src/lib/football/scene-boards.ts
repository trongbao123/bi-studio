import { BOARDS_BEFORE_POINT, MATCHES_PER_CARD, SCENE_LABELS, TABLE_ROWS_PER_CARD } from "./constants/scene.constant";
import { DEFAULT_THEME } from "./constants/team-kits.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import type { PremierLeagueFixture } from "./fixtures";
import { emptyContent, type SceneContent, type SceneMaker, type SceneMatch } from "./scene-content";
import type { FootballScriptInput } from "./scene-input";
import { confirmedMatch, fplMatch } from "./scene-meetings";
import { pictureContent, type StoryView } from "./scene-story";
import { leagueTable } from "./scene-table";
import { kickoffText } from "./scene-text";

interface MatchBoards {
  matches: SceneMatch[];
  parts: number;
  kind: FootballSceneKind;
  badge: string;
  reserved?: number;
}

interface BoardRequest {
  input: FootballScriptInput;
  parts: number;
  view: StoryView;
}

function fixed(scene: SceneContent): SceneMaker {
  return () => scene;
}

function chunked<T>({ items, size }: { items: T[]; size: number }): T[][] {
  const count = Math.ceil(items.length / size);
  const starts = Array.from(Array(count).keys(), (at) => at * size);

  return starts.map((from) => items.slice(from, from + size));
}

/** Thẻ bảng xen cảnh hình; không có thẻ nào thì toàn cảnh hình. */
export function boardMakers({ cards, view }: { cards: SceneContent[]; view: StoryView }): SceneMaker[] {
  const picture = pictureContent(view);
  if (cards.length === 0) {
    return [picture];
  }

  const groups = chunked({ items: cards, size: BOARDS_BEFORE_POINT });
  const withPicture = (group: SceneContent[]) => {
    const shown = group.map(fixed);

    return [...shown, picture];
  };

  return groups.flatMap(withPicture);
}

function matchCards({ matches, parts, kind, badge, reserved = 0 }: MatchBoards): SceneContent[] {
  const cycleLength = BOARDS_BEFORE_POINT + 1;
  const pictureScenes = Math.floor(parts / cycleLength);
  const boardScenes = parts - pictureScenes;
  const fewestCards = Math.ceil(matches.length / MATCHES_PER_CARD);
  const slots = Math.max(1, fewestCards, boardScenes - reserved);
  const wanted = Math.ceil(matches.length / slots);
  const size = Math.min(MATCHES_PER_CARD, Math.max(1, wanted));
  const groups = chunked({ items: matches, size });
  const base = emptyContent({ kind, theme: DEFAULT_THEME });

  return groups.map((group) => ({ ...base, badge, title: SCENE_LABELS.league, matches: group }));
}

function tableCards(season: PremierLeagueFixture[]): SceneContent[] {
  const rows = leagueTable(season) ?? [];
  const pages = chunked({ items: rows, size: TABLE_ROWS_PER_CARD });
  const base = emptyContent({ kind: FootballSceneKind.TABLE, theme: DEFAULT_THEME });
  const card = { ...base, badge: SCENE_LABELS.table, title: SCENE_LABELS.league, note: SCENE_LABELS.tableSource };

  return pages.map((page) => ({ ...card, rows: page }));
}

/** Bảng tỉ số lớn của một trận, ghi các báo đã nêu khi trận ngoài FPL. */
export function boardContent({ match, theme = DEFAULT_THEME }: { match: SceneMatch; theme?: string }): SceneContent {
  const base = emptyContent({ kind: FootballSceneKind.SCORE, theme });
  const title = match.league || SCENE_LABELS.results;
  const names = match.sources?.join(", ");
  const note = names ? `${SCENE_LABELS.accordingTo} ${names}` : "";

  return { ...base, badge: SCENE_LABELS.results, title, note, matches: [match] };
}

function comingMatch({ home, away, kickoff }: PremierLeagueFixture): SceneMatch {
  const when = kickoffText(kickoff);

  return { home, away, homeScore: null, awayScore: null, when };
}

/** Thẻ tỉ số rồi bảng xếp hạng cho đoạn điểm kết quả. */
export function resultMakers({ input, parts, view }: BoardRequest): SceneMaker[] {
  const matches = input.results.map(fplMatch);
  const confirmed = input.confirmedResults ?? [];
  const others = confirmed.map((result) => boardContent({ match: confirmedMatch(result) }));
  const season = input.fixtures ?? [];
  const table = matches.length ? tableCards(season) : [];
  const scores = matchCards({ matches, parts, kind: FootballSceneKind.SCORE, badge: SCENE_LABELS.results, reserved: table.length });

  const cards = [...scores, ...others, ...table];

  return boardMakers({ cards, view });
}

/** Thẻ lịch cho đoạn lịch đấu. */
export function fixtureMakers({ input, parts, view }: BoardRequest): SceneMaker[] {
  const matches = input.upcoming.map(comingMatch);
  const cards = matchCards({ matches, parts, kind: FootballSceneKind.FIXTURES, badge: SCENE_LABELS.fixtures });

  return boardMakers({ cards, view });
}
