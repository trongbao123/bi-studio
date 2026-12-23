import {
  ADVERB, BEFORE_TEAM, DRAW_VI, EN_BEAT, EN_DRAW_NOUNS, EN_DREW, EN_LOSS_NOUNS, EN_LOST, EN_WIN_NOUNS, LOSE_VI, SCORE, STATED, TEAM_B, WIN_VI,
} from "./constants/match-scores.constant";
import { ScoreShape } from "./enums/ScoreShape.enum";
import type { ScorePattern } from "./interfaces/score-pattern.interface";

function vietnamesePatterns({ shape, verbs }: { shape: ScoreShape; verbs: string }): ScorePattern[] {
  const verb = String.raw`(?<!\p{L})(?<!gỡ )(?:${verbs})(?!\p{L})${ADVERB}`;
  const object = String.raw`${verb}${TEAM_B}${STATED}\s+${SCORE}`;
  const versus = String.raw`${verb}${STATED}\s+${SCORE}(?:\s+[^§,]{0,30}?)??\s+(?:trước|với)${TEAM_B}`;
  const versusFirst = String.raw`${verb}\s+trước${TEAM_B}(?:\s+[^§,]{0,20}?)??\s+với (?:tỷ|tỉ) số\s+${SCORE}`;

  return [
    { shape, source: object },
    { shape, source: versus },
    { shape, source: versusFirst },
  ];
}

function englishPatterns({ shape, verbs, nouns }: { shape: ScoreShape; verbs: string; nouns: string }): ScorePattern[] {
  const verbFirst = String.raw`(?<![\p{L}-])(?:${verbs})${TEAM_B}\s+${SCORE}`;
  const scoreFirst = String.raw`${SCORE}\s+(?:[A-Za-z][A-Za-z-]*\s+){0,2}?(?:${nouns})\s+(?:at home\s+)?(?:over|against|at|to|by)${TEAM_B}`;

  return [
    { shape, source: verbFirst },
    { shape, source: scoreFirst },
  ];
}

const WON_AT = String.raw`(?<![\p{L}-])(?:won|win)\s+${SCORE}\s+(?:at|against|over)${TEAM_B}`;
const LOST_TO = String.raw`(?<![\p{L}-])lost\s+${SCORE}\s+(?:at|to)${TEAM_B}`;
const VICTORY_OF = String.raw`(?<!\p{L})chiến thắng${ADVERB}\s+${SCORE}\s+của\s+${BEFORE_TEAM}§(?<a>\d+)\s+trước${TEAM_B}`;
const SCORE_LINE = String.raw`§(?<a>\d+)\s+${SCORE}\s+§(?<b>\d+)`;

/** Mọi mẫu được tin; câu không khớp mẫu nào thì không lấy tỉ số. */
export const SCORE_PATTERNS: readonly ScorePattern[] = [
  ...vietnamesePatterns({ shape: ScoreShape.WIN, verbs: WIN_VI }),
  ...vietnamesePatterns({ shape: ScoreShape.LOSE, verbs: LOSE_VI }),
  ...vietnamesePatterns({ shape: ScoreShape.DRAW, verbs: DRAW_VI }),
  ...englishPatterns({ shape: ScoreShape.WIN, verbs: EN_BEAT, nouns: EN_WIN_NOUNS }),
  ...englishPatterns({ shape: ScoreShape.LOSE, verbs: EN_LOST, nouns: EN_LOSS_NOUNS }),
  ...englishPatterns({ shape: ScoreShape.DRAW, verbs: EN_DREW, nouns: EN_DRAW_NOUNS }),
  { shape: ScoreShape.WIN, source: WON_AT },
  { shape: ScoreShape.LOSE, source: LOST_TO },
  { shape: ScoreShape.WIN, source: VICTORY_OF },
  { shape: ScoreShape.LINE, source: SCORE_LINE },
];
