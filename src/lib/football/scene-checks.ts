import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import type { FootballScriptInput } from "./scene-input";
import { playedMatches } from "./scene-meetings";
import { leagueTable } from "./scene-table";
import { hasScoreText } from "./scene-text";
import type { FootballScene, SceneMatch } from "./scenes";

interface DrawnScene {
  scene: FootballScene;
  input: FootballScriptInput;
}

function sameMatch({ shown, source }: { shown: SceneMatch; source: SceneMatch }): boolean {
  const sameSides = shown.home === source.home && shown.away === source.away;
  const isResult = shown.homeScore !== null;
  const sameScore = shown.homeScore === source.homeScore && shown.awayScore === source.awayScore;
  const shownShootout = JSON.stringify(shown.penalties ?? null);
  const sourceShootout = JSON.stringify(source.penalties ?? null);
  const sameResult = sameScore && shownShootout === sourceShootout && shown.venueKnown === source.venueKnown;

  return sameSides && (!isResult || sameResult);
}

function comingCard({ home, away }: { home: string; away: string }): SceneMatch {
  return { home, away, homeScore: null, awayScore: null, when: "" };
}

function matchIssues({ scene, input }: DrawnScene): string[] {
  const isScore = scene.kind === FootballSceneKind.SCORE;
  const sources = isScore ? playedMatches(input) : input.upcoming.map(comingCard);
  const unknown = scene.matches.filter((shown) => !sources.some((source) => sameMatch({ shown, source })));

  return unknown.map((match) => `Thẻ ${match.home} ${match.homeScore}-${match.awayScore} ${match.away} không khớp dữ liệu nguồn`);
}

function tableIssues({ scene, input }: DrawnScene): string[] {
  if (scene.rows.length === 0) {
    return [];
  }

  const table = leagueTable(input.fixtures ?? []) ?? [];
  const entries = table.map((row) => [row.rank, JSON.stringify(row)] as const);
  const expected = new Map(entries);
  const wrong = scene.rows.filter((row) => expected.get(row.rank) !== JSON.stringify(row));

  return wrong.map((row) => `Hàng ${row.rank} (${row.team}) của bảng xếp hạng không khớp dữ liệu FPL`);
}

function textIssues({ scene }: DrawnScene): string[] {
  const { figure, quote } = scene.art;
  const texts = [scene.stamp, scene.badge, scene.title, scene.body, scene.note, figure?.value ?? "", quote ?? ""];
  const scored = texts.filter(hasScoreText);

  return scored.map((text) => `Chữ trên hình có tỉ số ngoài thẻ FPL: "${text}"`);
}

function drawnIssues(drawn: DrawnScene): string[] {
  const matches = matchIssues(drawn);
  const rows = tableIssues(drawn);
  const texts = textIssues(drawn);

  return [...matches, ...rows, ...texts];
}

/** Đối chiếu mọi tỉ số, lịch và bảng sắp vẽ với dữ liệu FPL; rỗng là đạt. */
export function footballSceneIssues({ scenes, input }: { scenes: FootballScene[]; input: FootballScriptInput }): string[] {
  const issuesOf = (scene: FootballScene) => drawnIssues({ scene, input });

  return scenes.flatMap(issuesOf);
}
