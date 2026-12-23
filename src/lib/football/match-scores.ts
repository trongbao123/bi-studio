import { MS_PER_DAY, MS_PER_HOUR } from "../video-highlights";
import { MATCH_DAY_UTC_HOUR, MIN_SCORE_SOURCES } from "./constants/match-scores.constant";
import type { PremierLeagueFixture } from "./fixtures";
import type { ConfirmedResult } from "./interfaces/confirmed-result.interface";
import { scoreClaims, type GoalsByTeam, type ScoreClaim } from "./match-score-claims";
import { dayLabel, vietnamDayNumber } from "./match-score-day";
import type { IdentifiedArticle, NewsWindow } from "./stories";
import { detectFootballTeams, footballTeamName } from "./teams";

/** Tỉ số loạt luân lưu theo đội nhà, đội khách. */
export interface Shootout {
  /** Số quả của đội nhà. */
  home: number;
  /** Số quả của đội khách. */
  away: number;
}

/** Kết quả đã xác nhận kèm thứ cần để soi lại: sân, luân lưu, ngày và mã bài. */
export interface ConfirmedMatch extends ConfirmedResult {
  /** `false` thì `home`/`away` chỉ là thứ tự nêu, không được nói đội nào đá sân nhà. */
  venueKnown: boolean;
  /** Loạt luân lưu khi ít nhất hai nguồn nêu. */
  penalties: Shootout | null;
  /** Ngày đá `dd/mm` giờ VN. */
  day: string;
  /** Mã các bài đã nêu tỉ số. */
  articleIds: string[];
}

interface MatchGroup {
  day: number;
  claims: ScoreClaim[];
}

interface ConfirmRequest {
  articles: IdentifiedArticle[];
  window: NewsWindow;
  fixtures: PremierLeagueFixture[];
}

const PUNCTUATION = /[^\p{L}\p{N}]+/gu;
const sameGoals = ({ first, second }: { first: GoalsByTeam; second: GoalsByTeam }): boolean => Object.entries(first).every(([team, goals]) => second[team] === goals);

function agreed(tallies: GoalsByTeam[]): boolean {
  const [known, ...others] = tallies;

  return others.every((other) => sameGoals({ first: known, second: other }));
}

function independentSources(claims: ScoreClaim[]): number {
  const keys = new Set<string>();
  const sentences = new Set<string>();
  for (const { sourceKey, sentence: stated } of claims) {
    const sentence = stated.normalize("NFC").toLowerCase().replace(PUNCTUATION, " ").trim();
    const repeated = keys.has(sourceKey) || sentences.has(sentence);
    if (!repeated) {
      keys.add(sourceKey);
      sentences.add(sentence);
    }
  }

  return keys.size;
}

function matchGroups(claims: ScoreClaim[]): MatchGroup[] {
  const stated = claims.filter((claim) => claim.day !== null);
  const dated = stated.toSorted((left, right) => Number(left.day) - Number(right.day));
  const groups: MatchGroup[] = [];
  for (const claim of dated) {
    addToGroup({ groups, claim });
  }

  return groups;
}

function addToGroup({ groups, claim }: { groups: MatchGroup[]; claim: ScoreClaim }): void {
  const day = Number(claim.day);
  const open = groups.at(-1);
  const sameMatch = open !== undefined && day - open.day <= 1;
  if (sameMatch) {
    open.claims.push(claim);
  } else {
    groups.push({ day, claims: [claim] });
  }
}

function publishedNear({ claim, day }: { claim: ScoreClaim; day: number }): boolean {
  const gap = vietnamDayNumber(claim.article.publishedAt) - day;
  const undated = claim.day === null;
  const justAfter = gap >= 0 && gap <= 1;

  return undated && justAfter;
}

function playedInFpl({ pair, day, fixtures }: { pair: string; day: number; fixtures: PremierLeagueFixture[] }): boolean {
  return fixtures.some((fixture) => isSameMatch({ fixture, pair, day }));
}

function isSameMatch({ fixture, pair, day }: { fixture: PremierLeagueFixture; pair: string; day: number }): boolean {
  const { home, away, kickoff } = fixture;
  const teams = detectFootballTeams(`${home} | ${away}`).toSorted((left, right) => left.localeCompare(right));
  const samePair = teams.join("+") === pair;
  const sameDay = Math.abs(vietnamDayNumber(kickoff) - day) <= 1;

  return samePair && sameDay;
}

interface OrderRequest {
  claims: ScoreClaim[];
  shootout: GoalsByTeam | null;
}

function orderOf({ claims, shootout }: OrderRequest) {
  const [{ goals }] = claims;
  const homes = claims.flatMap((claim) => claim.homes);
  const cues = new Set(homes);
  const [cued] = cues;
  const venueKnown = cues.size === 1;
  const spotKicks = shootout ?? {};
  const ranked = Object.keys(goals).toSorted((left, right) => goals[right] - goals[left] || spotKicks[right] - spotKicks[left] || left.localeCompare(right));
  const home = venueKnown ? cued : ranked[0];
  const away = ranked.find((team) => team !== home) ?? ranked[1];

  return { home, away, venueKnown };
}

function agreedShootout(claims: ScoreClaim[]): GoalsByTeam | null {
  const told = claims.filter((claim) => claim.shootout !== null);
  const enough = independentSources(told) >= MIN_SCORE_SOURCES;

  return enough ? told[0].shootout : null;
}

function penaltiesOf({ shootout, home, away }: { shootout: GoalsByTeam | null; home: string; away: string }): Shootout | null {
  if (!shootout) {
    return null;
  }

  const penalties = { home: shootout[home], away: shootout[away] };

  return penalties;
}

function mostNamedDay({ claims, day }: MatchGroup): number {
  const byDay = Object.groupBy(claims, (claim) => String(claim.day ?? day));
  const counts = Object.entries(byDay);
  const [[busiest]] = counts.toSorted(([, left = []], [, right = []]) => right.length - left.length);

  return Number(busiest);
}

function distinct(values: string[]): string[] {
  const unique = new Set(values);

  return [...unique];
}

function leagueOf(claims: ScoreClaim[]): string {
  const named = claims.map((claim) => claim.competition).filter(Boolean);
  const competitions = distinct(named);
  const [competition = ""] = competitions;
  const league = competitions.length === 1 ? competition : "";

  return league;
}

function toConfirmed(group: MatchGroup): ConfirmedMatch {
  const { claims } = group;
  const [{ goals }] = claims;
  const shootout = agreedShootout(claims);
  const { home, away, venueKnown } = orderOf({ claims, shootout });
  const played = mostNamedDay(group);
  const league = leagueOf(claims);
  const outlets = claims.map((claim) => claim.article.outlet);
  const ids = claims.map((claim) => claim.article.id);
  const playedAt = played * MS_PER_DAY + MATCH_DAY_UTC_HOUR * MS_PER_HOUR;
  const confirmed: ConfirmedMatch = {
    home: footballTeamName(home),
    away: footballTeamName(away),
    homeScore: goals[home],
    awayScore: goals[away],
    kickoff: new Date(playedAt),
    league,
    sources: distinct(outlets),
    venueKnown,
    penalties: penaltiesOf({ shootout, home, away }),
    day: dayLabel(played),
    articleIds: distinct(ids),
  };

  return confirmed;
}

interface PairRequest {
  pair: string;
  claims: ScoreClaim[];
  window: NewsWindow;
  fixtures: PremierLeagueFixture[];
}

interface MatchRequest {
  pair: string;
  group: MatchGroup;
  claims: ScoreClaim[];
}

function confirmMatch({ pair, group, claims }: MatchRequest): ConfirmedMatch[] {
  const { day, claims: dated } = group;
  const undated = claims.filter((claim) => publishedNear({ claim, day }));
  const stated = [...dated, ...undated];
  const covering = undated.filter((claim) => claim.aboutPair);
  const supporting = [...dated, ...covering];
  const tallies = stated.map((claim) => claim.goals);
  const shootouts = stated.flatMap((claim) => (claim.shootout ? [claim.shootout] : []));
  const sameShootout = shootouts.length === 0 || agreed(shootouts);
  const consistent = agreed(tallies) && sameShootout;
  const label = dayLabel(day);
  if (!consistent) {
    const versions = stated.map(({ article, goals }) => `${article.outlet} ${JSON.stringify(goals)}`);
    const listing = versions.join("; ");
    console.warn(`⚠ không nêu tỉ số ${pair} ngày ${label}, các báo ghi khác nhau: ${listing}`);

    return [];
  }
  if (independentSources(supporting) < MIN_SCORE_SOURCES) {
    console.warn(`⚠ không nêu tỉ số ${pair} ngày ${label}, mới có một nguồn: ${supporting[0].article.outlet}`);

    return [];
  }

  const confirmed = toConfirmed({ day, claims: supporting });

  return [confirmed];
}

function confirmPair({ pair, claims, window, fixtures }: PairRequest): ConfirmedMatch[] {
  const earliest = vietnamDayNumber(window.start) - 1;
  const latest = vietnamDayNumber(window.end);
  const recent = matchGroups(claims).filter(({ day }) => day >= earliest && day <= latest);
  const isOutsideFpl = ({ day }: MatchGroup) => !playedInFpl({ pair, day, fixtures });
  const outsideFpl = recent.filter(isOutsideFpl);

  return outsideFpl.flatMap((group) => confirmMatch({ pair, group, claims }));
}

/**
 * Khoá một trận đã nêu: cặp đội không phân thứ tự và ngày đá, để bản sau không kể lại như tin mới.
 * @param result - trận đã xác nhận
 * @returns khoá lưu cùng khung
 */
export function confirmedMatchKey({ home, away, day }: Pick<ConfirmedMatch, "home" | "away" | "day">): string {
  const pair = [home, away].toSorted().join("|");

  return `${pair}:${day}`;
}

/**
 * Trận chưa bản nào nêu.
 * @param query - trận đã xác nhận và khoá các trận đã nêu
 * @returns các trận còn mới, giữ thứ tự
 */
export function unreportedResults<Result extends Pick<ConfirmedMatch, "home" | "away" | "day">>({ results, reported = [] }: { results: Result[]; reported?: string[] }): Result[] {
  const told = new Set(reported);

  return results.filter((result) => !told.has(confirmedMatchKey(result)));
}

/**
 * Tỉ số giải ngoài Ngoại hạng Anh mà ít nhất hai báo nêu khớp; trận có trong FPL thì để FPL.
 *
 * @remarks Đọc chữ gốc của báo, trước khi gỡ tỉ số. Báo dịch hay chép nhau mà không dẫn nguồn và không trùng nguyên câu vẫn bị tính là hai nguồn.
 */
export function confirmFootballResults({ articles, window, fixtures }: ConfirmRequest): ConfirmedMatch[] {
  const claims = articles.flatMap(scoreClaims);
  const pairs = Object.entries(Object.groupBy(claims, (claim) => claim.pair));
  const confirmed = pairs.flatMap(([pair, grouped = []]) => confirmPair({ pair, claims: grouped, window, fixtures }));

  return confirmed.toSorted((left, right) => left.kickoff.getTime() - right.kickoff.getTime() || left.home.localeCompare(right.home));
}
