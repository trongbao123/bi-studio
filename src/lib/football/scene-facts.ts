import {
  ARRIVAL_PATTERN,
  DATE_PATTERN,
  DEPARTURE_PATTERN,
  INTEREST_PATTERN,
  NEGATION_PATTERN,
  QUOTE_PATTERN,
  ROUTE_PATTERN,
  TOPIC_PATTERNS,
} from "./constants/scene-facts.constant";
import type { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { figureOf, rankOf } from "./scene-figures";
import { sceneTeams } from "./scene-teams";
import { hasScoreText, narrationSentences } from "./scene-text";
import { detectFootballTeams } from "./teams";

const FORMER_TEAM = /(?<!\p{L})cựu(?: sao| cầu thủ)? \p{Lu}[\p{L}']*(?: \p{Lu}[\p{L}']*)?(?: và \p{Lu}[\p{L}']*)?/gu;
const OPPONENT_TEAM = /(?<!\p{L})(?:gặp|đối đầu(?: với)?|chạm trán(?: với)?|đấu với|tiếp đón) \p{Lu}[\p{L}']*(?: \p{Lu}[\p{L}']*){0,3}(?: và \p{Lu}[\p{L}']*(?: \p{Lu}[\p{L}']*){0,2})?/gu;

/** Con số chính kèm đơn vị, chép nguyên từ lời đọc. */
export interface SceneFigure {
  /** Số như trong lời đọc. */
  value: string;
  /** Đơn vị. */
  unit: string;
  /** Mã đội sở hữu con số, khi câu nêu rõ. */
  team?: string;
}

/** Ngày được đọc. */
export interface SceneDate {
  /** Ngày. */
  day: number;
  /** Tháng. */
  month: number;
  /** Năm, khi lời đọc nêu. */
  year?: number;
}

/** Đổi thứ hạng được đọc. */
export interface SceneRank {
  /** Hạng cũ. */
  from: number;
  /** Hạng mới. */
  to: number;
  /** Mã đội đổi hạng, khi câu nêu rõ. */
  team?: string;
}

/** Hướng chuyển nhượng mà lời đoạn nêu, theo mã đội của `teams.ts`. */
export interface TransferMove {
  /** Đội bị rời. */
  from?: string;
  /** Đội đến hoặc đội muốn có. */
  to?: string;
}

/** Những gì một khúc lời đọc nêu mà hình có thể vẽ. */
export interface SceneFacts {
  /** Mã đội được nêu. */
  teams: string[];
  /** Con số chính. */
  figure?: SceneFigure;
  /** Ngày. */
  date?: SceneDate;
  /** Đổi thứ hạng. */
  rank?: SceneRank;
  /** Câu trích ngắn. */
  quote?: string;
  /** Chủ đề theo từ khoá, xếp theo độ ưu tiên. */
  topics: FootballSceneKind[];
}

/** Đội được nêu như đội đang liên quan; "cựu sao X" không tính. */
export function teamsNamed(text: string): string[] {
  const current = text.replace(FORMER_TEAM, " ");

  return sceneTeams(current);
}

/** Đội mà cả tin nói tới: đội chỉ xuất hiện như đối thủ ("gặp Inter Milan") thì không tính. */
export function leadingTeams(text: string): string[] {
  const own = text.replace(OPPONENT_TEAM, " ");

  return teamsNamed(own);
}

function dateOf(text: string): SceneDate | undefined {
  const found = DATE_PATTERN.exec(text);
  if (!found) {
    return undefined;
  }

  const [, day, month, year] = found;
  const date = { day: Number(day), month: Number(month) };

  return year ? { ...date, year: Number(year) } : date;
}

/** Đọc đội, số, ngày, thứ hạng, câu trích và chủ đề từ một khúc lời đọc. */
export function sceneFacts(text: string): SceneFacts {
  const teams = teamsNamed(text);
  const figure = figureOf(text);
  const date = dateOf(text);
  const rank = rankOf(text);
  const quoted = QUOTE_PATTERN.exec(text)?.[1];
  const quote = quoted && !hasScoreText(quoted) ? quoted : undefined;
  const matched = TOPIC_PATTERNS.filter(([, pattern]) => pattern.test(text));
  const topics = matched.map(([kind]) => kind);

  return { teams, figure, date, rank, quote, topics };
}

const firstTeam = (text: string) => detectFootballTeams(text).at(0);

function routeMove(sentence: string): TransferMove | null {
  const found = ROUTE_PATTERN.exec(sentence);
  if (!found) {
    return null;
  }

  const from = firstTeam(found[1]);
  const to = firstTeam(found[2]);

  return from || to ? { from, to } : null;
}

function arrivalMove(sentence: string): TransferMove | null {
  const found = ARRIVAL_PATTERN.exec(sentence);
  const to = found ? firstTeam(found[1]) : undefined;

  return to ? { to } : null;
}

function interestMove(sentence: string): TransferMove | null {
  const found = INTEREST_PATTERN.exec(sentence);
  if (!found) {
    return null;
  }

  const before = sentence.slice(0, found.index);
  const to = detectFootballTeams(before).at(-1);

  return to ? { to } : null;
}

function departureMove(sentence: string): TransferMove | null {
  const found = DEPARTURE_PATTERN.exec(sentence);
  const from = found ? firstTeam(found[1]) : undefined;

  return from ? { from } : null;
}

const MOVE_READERS = [routeMove, arrivalMove, interestMove, departureMove];

function sentenceMove(sentence: string): TransferMove | null {
  if (NEGATION_PATTERN.test(sentence)) {
    return null;
  }

  for (const read of MOVE_READERS) {
    const move = read(sentence);
    if (move) {
      return move;
    }
  }

  return null;
}

/** Hướng chuyển nhượng đầu tiên mà lời nêu rõ; câu phủ định hay không nêu đội thì `null`. */
export function transferMove(text: string): TransferMove | null {
  const sentences = narrationSentences(text);
  const moves = sentences.map(sentenceMove);

  return moves.find((move) => move !== null) ?? null;
}
