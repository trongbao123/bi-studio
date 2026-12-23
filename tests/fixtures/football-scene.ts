import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import type { PremierLeagueFixture, PremierLeagueResult } from "@/lib/football/fixtures";
import type { FootballScriptInput, SegmentTiming } from "@/lib/football/scene-input";

const CUE_SECONDS = 3;

/** Mốc giọng giả: các đoạn nối tiếp, mỗi cue khoảng 3 giây. */
export function timingsOf({ seconds, text = "Một câu lời đọc ngắn." }: { seconds: number[]; text?: string }): SegmentTiming[] {
  let start = 0;

  return seconds.map((length) => {
    const count = Math.max(1, Math.round(length / CUE_SECONDS));
    const step = length / count;
    const from = start;
    const cues = Array.from({ length: count }, (_item, at) => ({ start: from + at * step, end: from + (at + 1) * step, text }));
    start += length;

    return { start: from, end: start, cues };
  });
}

/** Một trận đã xong. */
export function match({ home, away, homeScore, awayScore, id = 1 }: { home: string; away: string; homeScore: number; awayScore: number; id?: number }): PremierLeagueResult {
  return { id, kickoff: new Date("2026-12-22T19:00:00Z"), finished: true, started: true, home, away, homeScore, awayScore };
}

/** Cả mùa vòng tròn hai lượt của 20 đội; `finished` trận đầu đã xong với tỉ số 1-0. */
export function season(finished: number): PremierLeagueFixture[] {
  const teams = Array.from({ length: 20 }, (_item, at) => `Đội ${String(at + 1).padStart(2, "0")}`);
  const pairs = teams.flatMap((home) => teams.filter((away) => away !== home).map((away) => [home, away]));

  return pairs.map(([home, away], at) => {
    const done = at < finished;

    return { id: at + 1, kickoff: new Date("2026-09-01T12:00:00Z"), finished: done, started: done, home, away, homeScore: done ? 1 : null, awayScore: done ? 0 : null };
  });
}

/** Kịch bản mẫu: mở đầu, một tin, kết. */
export function scriptInput(overrides: Partial<FootballScriptInput> = {}): FootballScriptInput {
  return {
    date: "2026-12-23",
    edition: FootballEdition.MORNING,
    title: "Bản tin bóng đá sáng nay",
    segments: [
      { kind: "mo-dau", storyIds: [], text: "Xin chào các bạn." },
      { kind: "tin", storyIds: ["t1"], text: "Câu lời đọc của tin một." },
      { kind: "ket", storyIds: [], text: "Hẹn gặp lại." },
    ],
    stories: [{ storyIds: ["t1"], headline: "Tin số một", outlets: ["BBC"], transfer: "khong-phai" }],
    results: [],
    upcoming: [],
    ...overrides,
  };
}
