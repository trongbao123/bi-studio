import { SCORE_CITY_ALIASES } from "./constants/match-scores.constant";
import { locateFootballTeams } from "./teams";

/** Một lần nhắc tên đội, kèm vị trí ký tự. */
export interface TeamMention {
  team: string;
  start: number;
  end: number;
}

interface Word {
  text: string;
  start: number;
  end: number;
}

interface Named {
  mention: TeamMention;
  length: number;
}

const MAX_NAME_WORDS = 4;

function soleTeam(words: Word[]): string | null {
  const phrase = words.map((word) => word.text).join(" ");
  const spans = locateFootballTeams({ text: phrase, extra: SCORE_CITY_ALIASES });
  const [team, other] = spans.map((span) => span.team);
  if (!team || other) {
    return null;
  }

  return team;
}

function namedSpan({ words, index, length }: { words: Word[]; index: number; length: number }): Named[] {
  const slice = words.slice(index, index + length);
  const team = soleTeam(slice);
  if (team === null || soleTeam(slice.slice(1)) === team) {
    return [];
  }

  const last = slice[slice.length - 1];

  return [{ mention: { team, start: slice[0].start, end: last.end }, length: slice.length }];
}

function mentionAt({ words, index }: { words: Word[]; index: number }): Named | undefined {
  const lengths = Array.from({ length: MAX_NAME_WORDS }, (_item, offset) => offset + 1);
  const spans = lengths.flatMap((length) => namedSpan({ words, index, length }));
  const firstOfEach = spans.filter((span, at) => spans.findIndex((other) => other.mention.team === span.mention.team) === at);

  return firstOfEach.at(-1);
}

function toWord(match: RegExpExecArray): Word {
  const [text] = match;

  return { text, start: match.index, end: match.index + text.length };
}

/** Các đội được nhắc theo thứ tự xuất hiện, kể cả nhắc lại. */
export function teamMentions(sentence: string): TeamMention[] {
  const matches = [...sentence.matchAll(/\S+/g)];
  const words = matches.map(toWord);
  const named: { index: number; found: Named }[] = [];
  for (const index of words.keys()) {
    const previous = named.at(-1);
    const covered = previous ? previous.index + previous.found.length : 0;
    const found = index < covered ? undefined : mentionAt({ words, index });
    if (found) {
      named.push({ index, found });
    }
  }

  return named.map(({ found }) => found.mention);
}
