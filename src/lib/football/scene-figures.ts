import {
  CLAUSE_PATTERN,
  FIGURE_PATTERNS,
  OBJECT_LEAD_PATTERN,
  RANK_PATTERN,
  SUBJECT_LEAD_PATTERN,
  TEAM_UNIT_PATTERN,
} from "./constants/scene-facts.constant";
import type { SceneFigure, SceneRank } from "./scene-facts";
import { sceneTeamSpans, spellNumbers } from "./scene-teams";
import { narrationSentences } from "./scene-text";

interface Clause {
  text: string;
  start: number;
}

function clausesOf(sentence: string): Clause[] {
  const pieces = sentence.split(CLAUSE_PATTERN);
  const clauses: Clause[] = [];
  let searched = 0;
  for (const text of pieces) {
    const start = sentence.indexOf(text, searched);
    clauses.push({ text, start });
    searched = start + text.length;
  }

  return clauses;
}

function subjectsOf(clause: string): string[] {
  const spans = sceneTeamSpans(clause);
  const subjects = spans.filter((span) => !OBJECT_LEAD_PATTERN.test(clause.slice(0, span.start)));

  return subjects.map((span) => span.team);
}

function openingSubject(clause: string): string | undefined {
  const first = sceneTeamSpans(clause).at(0);
  if (first === undefined) {
    return undefined;
  }

  const lead = clause.slice(0, first.start);

  return SUBJECT_LEAD_PATTERN.test(lead) ? first.team : undefined;
}

function ownerAt({ sentence, at }: { sentence: string; at: number }): string | undefined {
  const clauses = clausesOf(sentence);
  const index = clauses.findLastIndex((clause) => clause.start <= at);
  const here = clauses[index]?.text ?? "";
  const subjects = subjectsOf(here);
  if (subjects.length > 0) {
    return subjects.length === 1 ? subjects[0] : undefined;
  }

  const previous = clauses.slice(0, index).at(-1);

  return previous === undefined ? undefined : openingSubject(previous.text);
}

function figureIn(sentence: string): SceneFigure | undefined {
  for (const pattern of FIGURE_PATTERNS) {
    const found = pattern.exec(sentence);
    if (found) {
      const [, value, unit] = found;
      const team = ownerAt({ sentence, at: found.index });

      return team ? { value, unit, team } : { value, unit };
    }
  }

  return undefined;
}

function rankIn(sentence: string): SceneRank | undefined {
  const found = RANK_PATTERN.exec(sentence);
  if (!found) {
    return undefined;
  }

  const rank = { from: Number(found[1]), to: Number(found[2]) };
  const team = ownerAt({ sentence, at: found.index });

  return team ? { ...rank, team } : rank;
}

/** Con số đầu tiên được đọc, kèm đội khi câu nêu rõ. */
export function figureOf(text: string): SceneFigure | undefined {
  const written = spellNumbers(text);
  const figures = narrationSentences(written).map(figureIn);

  return figures.find((figure) => figure !== undefined);
}

/** Đổi thứ hạng đầu tiên được đọc, kèm đội khi câu nêu rõ. */
export function rankOf(text: string): SceneRank | undefined {
  const ranks = narrationSentences(text).map(rankIn);

  return ranks.find((rank) => rank !== undefined);
}

/** Con số đủ rõ để đưa lên hình: số thành tích bóng đá phải biết của đội nào. */
export function isShowableFigure({ unit, team }: SceneFigure): boolean {
  const needsTeam = TEAM_UNIT_PATTERN.test(unit);

  return !needsTeam || team !== undefined;
}
