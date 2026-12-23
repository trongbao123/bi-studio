import { FootballSceneKind } from "../enums/FootballSceneKind.enum";

/** Font tiêu đề và con số. */
export const FONT_HEADLINE = "Anton";
/** Font chữ thường và phụ đề. */
export const FONT_BODY = "Be Vietnam Pro";
/** Tệp font nạp cho resvg; không dùng font hệ thống để hình giống nhau trên mọi máy. */
export const SCENE_FONT_FILES = ["pipeline/fonts/Anton-Regular.ttf", "pipeline/fonts/BeVietnamPro-Bold.ttf"];

/** Bảng màu chung. */
export const SCENE_COLORS = {
  backgroundTop: "#172a63",
  backgroundBottom: "#24428c",
  subtitleBand: "#0d1838",
  panel: "#0f1d47",
  text: "#ffffff",
  muted: "#c8d4f5",
  ink: "#10152b",
} as const;

/** Màu nhấn của từng loại cảnh. */
export const KIND_ACCENTS: Readonly<Record<FootballSceneKind, string>> = {
  [FootballSceneKind.INTRO]: "#ffd23f",
  [FootballSceneKind.HEADLINE]: "#ffd23f",
  [FootballSceneKind.POINT]: "#4fd1ff",
  [FootballSceneKind.SCORE]: "#3ee08f",
  [FootballSceneKind.FIXTURES]: "#4fd1ff",
  [FootballSceneKind.RUMOUR]: "#ff9f43",
  [FootballSceneKind.TABLE]: "#3ee08f",
  [FootballSceneKind.OUTRO]: "#ffd23f",
};

/** Màu áo nhận diện theo tên đội FPL; chỉ dùng làm vạch màu, không dùng logo. */
export const TEAM_COLORS: Readonly<Record<string, string>> = {
  Arsenal: "#ef0107",
  "Aston Villa": "#95bfe5",
  Bournemouth: "#da291c",
  Brentford: "#e30613",
  Brighton: "#0057b8",
  Chelsea: "#1f6fe0",
  Coventry: "#59cbe8",
  "Crystal Palace": "#1b458f",
  Everton: "#1a5dc9",
  Fulham: "#f2f2f2",
  Hull: "#f5a12d",
  Ipswich: "#3a64d8",
  Leeds: "#ffcd00",
  Liverpool: "#c8102e",
  "Man City": "#6cabdd",
  "Man Utd": "#da291c",
  Newcastle: "#e6e6e6",
  "Nott'm Forest": "#dd0000",
  Spurs: "#dfe4f2",
  Sunderland: "#eb172b",
};
/** Đội chưa có trong bảng màu. */
export const FALLBACK_TEAM_COLOR = "#8f9bc4";

/** Cỡ và lề phụ đề trên khung 1920×1080. */
export const SUBTITLE_STYLE = { fontSize: 72, marginV: 40, marginH: 120, maxLines: 2 } as const;

/** Tăng khi đổi cách vẽ để cảnh đã cất được dựng lại. */
export const LAYOUT_VERSION = 1;
/** Số cảnh dựng cùng lúc. */
export const SCENE_PARALLEL = 3;
/** Số luồng x264 của mỗi cảnh. */
export const SCENE_THREADS = 2;

/** Số chữ mỗi dòng phụ đề. */
export const FOOTBALL_CUE_CHARS = 48;
/** Tốc độ đọc bản tin so với giọng gốc. */
export const FOOTBALL_VOICE_TEMPO = 1.1;
/** Nhạc nền nhẹ (Kevin MacLeod, CC BY 4.0, bắt buộc ghi công). */
export const FOOTBALL_MUSIC_TRACKS = ["pipeline/music/life/Lasting Hope.mp3", "pipeline/music/life/Fireflies and Stardust.mp3"];
/** Âm lượng nhạc nền. */
export const FOOTBALL_MUSIC_GAIN = 0.12;
/** Chuẩn hoá độ to giọng đọc trước khi trộn. */
export const VOICE_LOUDNORM = "loudnorm=I=-16:TP=-2:LRA=11";
/** Giọng đọc nhỏ hơn mức này (LUFS) coi là câm. */
export const SILENT_VOICE_LUFS = -45;
