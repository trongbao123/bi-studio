import { FootballRegion } from "../enums/FootballRegion.enum";
import { KitPattern } from "../enums/KitPattern.enum";
import type { TeamKit } from "../interfaces/team-kit.interface";

const WHITE = "#ffffff";
const BLACK = "#111111";
const PALE = "#f4f4f4";
const RED = "#da291c";
const CRIMSON = "#c8102e";
const ROYAL = "#0057b8";
const INK = "#1f1f1f";
const GOLD = "#ffd200";
const { SOLID, STRIPES, SLEEVES } = KitPattern;

/** Áo của các đội `teams.ts` nhận ra được. */
export const TEAM_KITS: Readonly<Record<string, TeamKit>> = {
  "man-utd": { name: "Man Utd", primary: RED, secondary: BLACK, pattern: SOLID },
  "man-city": { name: "Man City", primary: "#6cabdd", secondary: WHITE, pattern: SOLID },
  arsenal: { name: "Arsenal", primary: "#ef0107", secondary: WHITE, pattern: SLEEVES },
  "aston-villa": { name: "Aston Villa", primary: "#670e36", secondary: "#95bfe5", pattern: SLEEVES },
  bournemouth: { name: "Bournemouth", primary: RED, secondary: BLACK, pattern: STRIPES },
  brentford: { name: "Brentford", primary: "#e30613", secondary: WHITE, pattern: STRIPES },
  brighton: { name: "Brighton", primary: ROYAL, secondary: WHITE, pattern: STRIPES },
  chelsea: { name: "Chelsea", primary: "#034694", secondary: WHITE, pattern: SOLID },
  coventry: { name: "Coventry", primary: "#59cbe8", secondary: WHITE, pattern: SOLID },
  "crystal-palace": { name: "Crystal Palace", primary: "#1b458f", secondary: "#c4122e", pattern: STRIPES },
  everton: { name: "Everton", primary: "#003399", secondary: WHITE, pattern: SOLID },
  fulham: { name: "Fulham", primary: "#f2f2f2", secondary: BLACK, pattern: SOLID },
  hull: { name: "Hull", primary: "#f5a12d", secondary: BLACK, pattern: STRIPES },
  ipswich: { name: "Ipswich", primary: "#3a64d8", secondary: WHITE, pattern: SLEEVES },
  leeds: { name: "Leeds", primary: PALE, secondary: "#1d428a", pattern: SOLID },
  liverpool: { name: "Liverpool", primary: CRIMSON, secondary: WHITE, pattern: SOLID },
  newcastle: { name: "Newcastle", primary: INK, secondary: WHITE, pattern: STRIPES },
  "nottingham-forest": { name: "Nottingham Forest", primary: "#dd0000", secondary: WHITE, pattern: SOLID },
  tottenham: { name: "Tottenham", primary: PALE, secondary: "#132257", pattern: SOLID },
  sunderland: { name: "Sunderland", primary: "#eb172b", secondary: WHITE, pattern: STRIPES },
  "real-madrid": { name: "Real Madrid", primary: PALE, secondary: "#febe10", pattern: SOLID },
  barcelona: { name: "Barcelona", primary: "#a50044", secondary: "#004d98", pattern: STRIPES },
  atletico: { name: "Atletico", primary: "#cb3524", secondary: WHITE, pattern: STRIPES },
  bayern: { name: "Bayern", primary: "#dc052d", secondary: WHITE, pattern: SOLID },
  dortmund: { name: "Dortmund", primary: "#fde100", secondary: BLACK, pattern: SOLID },
  leverkusen: { name: "Leverkusen", primary: "#e32221", secondary: BLACK, pattern: SOLID },
  "inter-miami": { name: "Inter Miami", primary: "#f7b5cd", secondary: BLACK, pattern: SOLID },
  "inter-milan": { name: "Inter Milan", primary: ROYAL, secondary: BLACK, pattern: STRIPES },
  "ac-milan": { name: "AC Milan", primary: "#fb090b", secondary: BLACK, pattern: STRIPES },
  juventus: { name: "Juventus", primary: INK, secondary: WHITE, pattern: STRIPES },
  napoli: { name: "Napoli", primary: "#12a0d7", secondary: WHITE, pattern: SOLID },
  roma: { name: "Roma", primary: "#8e1f2f", secondary: "#f0bc42", pattern: SOLID },
  lazio: { name: "Lazio", primary: "#87d8f7", secondary: "#0b2a4a", pattern: SOLID },
  psg: { name: "PSG", primary: "#004170", secondary: RED, pattern: SLEEVES },
  "al-nassr": { name: "Al Nassr", primary: GOLD, secondary: "#0033a0", pattern: SOLID },
  hagl: { name: "HAGL", primary: "#f47b20", secondary: WHITE, pattern: SOLID },
  cahn: { name: "Công an Hà Nội", primary: "#b5121b", secondary: GOLD, pattern: SOLID },
  "ha-noi": { name: "Hà Nội FC", primary: "#6a2c91", secondary: GOLD, pattern: SOLID },
  "nam-dinh": { name: "Nam Định", primary: "#0b8a3c", secondary: WHITE, pattern: SOLID },
  "ha-tinh": { name: "Hà Tĩnh", primary: CRIMSON, secondary: WHITE, pattern: SOLID },
  "ninh-binh": { name: "Ninh Bình", primary: "#0a4ea2", secondary: GOLD, pattern: SOLID },
  "the-cong": { name: "Thể Công Viettel", primary: "#d71920", secondary: WHITE, pattern: SOLID },
  "viet-nam": { name: "Việt Nam", primary: "#da251d", secondary: "#ffdd00", pattern: SOLID },
  "da-nang": { name: "Đà Nẵng", primary: "#f26a21", secondary: "#0033a0", pattern: SLEEVES },
  cahcm: { name: "Công an TP.HCM", primary: "#c8102e", secondary: GOLD, pattern: SLEEVES },
  "dong-nai": { name: "Đồng Nai", primary: "#0b7a3e", secondary: GOLD, pattern: STRIPES },
  slna: { name: "SLNA", primary: "#ffd200", secondary: "#b5121b", pattern: SOLID },
  "thanh-hoa": { name: "Thanh Hóa", primary: "#ffcd00", secondary: "#0033a0", pattern: SLEEVES },
  "hai-phong": { name: "Hải Phòng", primary: "#d71920", secondary: GOLD, pattern: STRIPES },
  "bac-ninh": { name: "Bắc Ninh", primary: "#0057b8", secondary: WHITE, pattern: SLEEVES },
  becamex: { name: "Becamex", primary: "#1b458f", secondary: WHITE, pattern: STRIPES },
  espanyol: { name: "Espanyol", primary: "#0072ce", secondary: WHITE, pattern: STRIPES },
  "al-hilal": { name: "Al Hilal", primary: "#0f4fbf", secondary: WHITE, pattern: SOLID },
};

/** Áo trung tính cho cầu thủ đang chuyển tới hay đi khỏi một đội không được nêu. */
export const UNKNOWN_KIT: TeamKit = { name: "", primary: "#9aa4bf", secondary: WHITE, pattern: SOLID };

/** Màu áo quá sáng để làm nền; nền lấy màu phụ. */
export const PALE_PRIMARIES: readonly string[] = [PALE, "#f2f2f2", "#fde100", GOLD];

/** Màu chủ đạo theo mảng tin. */
export const REGION_THEMES: Readonly<Record<string, string>> = {
  [FootballRegion.VIETNAM]: "#b3122b",
  [FootballRegion.ENGLAND]: "#6b2fa0",
  [FootballRegion.EUROPE]: "#1159b8",
  [FootballRegion.OTHER]: "#0f8a7a",
};

/** Tên mảng trên cảnh chuyển. */
export const REGION_LABELS: Readonly<Record<string, string>> = {
  [FootballRegion.VIETNAM]: "VIỆT NAM",
  [FootballRegion.ENGLAND]: "ANH",
  [FootballRegion.EUROPE]: "CHÂU ÂU",
  [FootballRegion.OTHER]: "THẾ GIỚI",
};

/** Màu trầm cho tin tòa án hoặc đau buồn. */
export const MUTED_THEME = "#4a5468";
/** Màu khi không rõ đội và mảng. */
export const DEFAULT_THEME = "#2447a8";
