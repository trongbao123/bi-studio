const TEAM_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "man-utd": ["Manchester United", "Man Utd", "Man United", String.raw`M\.U\.?`, "MU", "Quỷ đỏ"],
  "man-city": ["Manchester City", String.raw`Man\.?City`, "Man City"],
  arsenal: ["Arsenal", "Pháo thủ"],
  "aston-villa": ["Aston Villa", String.raw`(?<!David )Villa`],
  bournemouth: ["Bournemouth"],
  brentford: ["Brentford"],
  brighton: ["Brighton"],
  chelsea: ["Chelsea"],
  coventry: ["Coventry City", "Coventry"],
  "crystal-palace": ["Crystal Palace", "Palace"],
  everton: ["Everton"],
  fulham: ["Fulham"],
  hull: ["Hull City", "Hull"],
  ipswich: ["Ipswich Town", "Ipswich"],
  leeds: ["Leeds United", "Leeds"],
  liverpool: ["Liverpool"],
  newcastle: ["Newcastle United", "Newcastle"],
  "nottingham-forest": ["Nottingham Forest", "Nott'm Forest", "Nottingham", "Forest"],
  tottenham: ["Tottenham Hotspur", "Tottenham", "Spurs"],
  sunderland: ["Sunderland"],
  "real-madrid": ["Real Madrid"],
  barcelona: ["Barcelona", "Barca", "Barça"],
  atletico: ["Atletico Madrid", "Atlético Madrid", "Atletico", "Atlético"],
  bayern: ["Bayern Munich", "Bayern"],
  dortmund: ["Borussia Dortmund", "Dortmund"],
  leverkusen: ["Bayer Leverkusen", "Leverkusen"],
  "inter-miami": ["Inter Miami"],
  "inter-milan": ["Inter Milan", String.raw`Inter(?! Miami)`],
  "ac-milan": ["AC Milan"],
  juventus: ["Juventus"],
  napoli: ["Napoli"],
  roma: ["AS Roma", "Roma"],
  lazio: ["Lazio"],
  psg: ["Paris Saint-Germain", "PSG"],
  "al-nassr": ["Al Nassr", "Al-Nassr"],
  hagl: ["Hoàng Anh Gia Lai", "HAGL"],
  cahn: ["Công an Hà Nội", "Công An Hà Nội", "CAHN"],
  "ha-noi": ["CLB Hà Nội", "Hà Nội FC"],
  "nam-dinh": ["Thép Xanh Nam Định", "CLB Nam Định", "Nam Định"],
  "ha-tinh": ["Hồng Lĩnh Hà Tĩnh", "CLB Hà Tĩnh", "Hà Tĩnh"],
  "ninh-binh": ["CLB Ninh Bình", "Ninh Bình"],
  "the-cong": ["Thể Công Viettel", "Thể Công - Viettel", "Thể Công"],
  "viet-nam": ["đội tuyển Việt Nam", "tuyển Việt Nam", "Đội tuyển Việt Nam", "Việt Nam"],
  cahcm: ["Công an TP.HCM", "Công An TP.HCM", "Công an TPHCM", "Công An TPHCM"],
  "dong-nai": ["CLB Thành phố Đồng Nai", "Thành phố Đồng Nai", "CLB TP Đồng Nai", String.raw`CLB TP\.Đồng Nai`, "CLB Đồng Nai"],
  slna: ["Sông Lam Nghệ An", "SL Nghệ An", "SLNA"],
  "thanh-hoa": ["CLB Thanh Hóa", "Đông Á Thanh Hóa", "CLB Thanh Hoá"],
  "hai-phong": ["CLB Hải Phòng"],
  "bac-ninh": ["CLB Bắc Ninh"],
  "da-nang": ["SHB Đà Nẵng", "CLB Đà Nẵng"],
  becamex: ["Becamex TPHCM", "Becamex Bình Dương", "Becamex"],
  atalanta: ["Atalanta"],
  fiorentina: ["Fiorentina"],
  bologna: ["Bologna"],
  torino: ["Torino"],
  udinese: ["Udinese"],
  genoa: ["Genoa"],
  cagliari: ["Cagliari"],
  sevilla: ["Sevilla"],
  valencia: ["Valencia"],
  villarreal: ["Villarreal"],
  sociedad: ["Real Sociedad", "Sociedad"],
  bilbao: ["Athletic Bilbao", "Athletic Club"],
  betis: ["Real Betis", "Betis"],
  deportivo: ["Deportivo La Coruna", "Deportivo La Coruña", String.raw`Deportivo(?! \p{Lu})`],
  celta: ["Celta Vigo", "Celta"],
  alaves: ["Alavés", "Alaves"],
  getafe: ["Getafe"],
  osasuna: ["Osasuna"],
  girona: ["Girona"],
  leipzig: ["RB Leipzig", "Leipzig"],
  stuttgart: ["VfB Stuttgart", "Stuttgart"],
  frankfurt: ["Eintracht Frankfurt"],
  wolfsburg: ["Wolfsburg"],
  gladbach: ["Borussia Mönchengladbach", "Mönchengladbach", "Gladbach"],
  bremen: ["Werder Bremen"],
  marseille: ["Olympique Marseille", "Marseille"],
  monaco: ["AS Monaco"],
  lyon: ["Olympique Lyon", "Lyon"],
  lille: ["Lille"],
  nice: ["OGC Nice"],
  lens: ["RC Lens"],
  "al-kholood": ["Al Kholood", "Al-Kholood"],
  "al-ahli": ["Al Ahli", "Al-Ahli"],
  "thai-lan": ["đội tuyển Thái Lan", "tuyển Thái Lan"],
  malaysia: ["đội tuyển Malaysia", "tuyển Malaysia"],
  indonesia: ["đội tuyển Indonesia", "tuyển Indonesia"],
  singapore: ["đội tuyển Singapore", "tuyển Singapore"],
  "trung-quoc": ["đội tuyển Trung Quốc", "tuyển Trung Quốc"],
  "nhat-ban": ["đội tuyển Nhật Bản", "tuyển Nhật Bản"],
  "han-quoc": ["đội tuyển Hàn Quốc", "tuyển Hàn Quốc"],
};

const DISPLAY_NAMES: Readonly<Record<string, string>> = {
  "viet-nam": "Việt Nam",
  "thai-lan": "Thái Lan",
  malaysia: "Malaysia",
  indonesia: "Indonesia",
  singapore: "Singapore",
  "trung-quoc": "Trung Quốc",
  "nhat-ban": "Nhật Bản",
  "han-quoc": "Hàn Quốc",
};

function teamPattern([team, aliases]: [string, readonly string[]]) {
  const alternatives = aliases.join("|");
  const pattern = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${alternatives})(?![\p{L}\p{N}])`, "gu");

  return { team, pattern };
}

const TEAM_PATTERNS = Object.entries(TEAM_ALIASES).map(teamPattern);

/** Mã các đội được nhắc trong chữ, theo thứ tự xuất hiện; mọi cách gọi của một đội cho cùng một mã. */
export function detectFootballTeams(text: string): string[] {
  const positions = TEAM_PATTERNS.map(({ team, pattern }) => ({ team, at: text.search(pattern) }));
  const mentioned = positions.filter(({ at }) => at >= 0).toSorted((left, right) => left.at - right.at);

  return mentioned.map(({ team }) => team);
}

/** Một chỗ tên đội xuất hiện trong chữ, không kèm dấu câu. */
export interface TeamSpan {
  /** Mã đội. */
  team: string;
  /** Vị trí ký tự đầu. */
  start: number;
  /** Vị trí ngay sau ký tự cuối. */
  end: number;
}

function spansOf({ text, team, pattern }: { text: string; team: string; pattern: RegExp }): TeamSpan[] {
  const matches = [...text.matchAll(pattern)];

  return matches.map((match) => ({ team, start: match.index, end: match.index + match[0].length }));
}

/** Mọi chỗ nhắc đội theo thứ tự, không chồng nhau (tên dài thắng); `extra` là cách gọi chỉ đúng trong ngữ cảnh của nơi gọi. */
export function locateFootballTeams({ text, extra = {} }: { text: string; extra?: Readonly<Record<string, readonly string[]>> }): TeamSpan[] {
  const contextual = Object.entries(extra).map(teamPattern);
  const patterns = [...TEAM_PATTERNS, ...contextual];
  const found = patterns.flatMap(({ team, pattern }) => spansOf({ text, team, pattern }));
  const ordered = found.toSorted((left, right) => left.start - right.start || right.end - left.end);
  const spans: TeamSpan[] = [];
  for (const span of ordered) {
    const takenUntil = spans.at(-1)?.end ?? 0;
    if (span.start >= takenUntil) {
      spans.push(span);
    }
  }

  return spans;
}

/** Tên để nêu của một mã đội. */
export function footballTeamName(team: string): string {
  return DISPLAY_NAMES[team] ?? TEAM_ALIASES[team][0];
}

/** Chữ còn lại sau khi bỏ tên đội, để không coi một phần tên đội là tên người. */
export function stripTeamNames(text: string): string {
  return TEAM_PATTERNS.reduce((rest, { pattern }) => rest.replace(pattern, " | "), text);
}
