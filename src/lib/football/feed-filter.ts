import { FOOTBALL_WORDS, NOISE_WORDS, OTHER_SPORT_WORDS } from "./constants/news-keywords.constant";
import { wordPattern } from "./feed-text";
import { detectFootballTeams } from "./teams";

const FOOTBALL = wordPattern(FOOTBALL_WORDS);
const OTHER_SPORT = wordPattern(OTHER_SPORT_WORDS);
const NOISE = wordPattern(NOISE_WORDS);
const COUNTRY_TEAM = "viet-nam";

interface FootballCandidate {
  title: string;
  summary: string;
  footballOnly: boolean;
}

function mentionsFootball(text: string): boolean {
  const clubs = detectFootballTeams(text).filter((team) => team !== COUNTRY_TEAM);

  return FOOTBALL.test(text) || clubs.length > 0;
}

/** Bài có phải tin bóng đá không; môn khác ở tiêu đề luôn thắng từ khoá bóng đá. */
export function isFootballNews({ title, summary, footballOnly }: FootballCandidate): boolean {
  if (NOISE.test(title)) {
    return false;
  }
  if (footballOnly) {
    return true;
  }
  if (OTHER_SPORT.test(title)) {
    return false;
  }
  if (mentionsFootball(title)) {
    return true;
  }

  return !OTHER_SPORT.test(summary) && mentionsFootball(summary);
}
