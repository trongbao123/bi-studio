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
  "the-cong": ["Thể Công Viettel", "Thể Công"],
  "viet-nam": ["đội tuyển Việt Nam", "tuyển Việt Nam", "Đội tuyển Việt Nam", "Việt Nam"],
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

/** Chữ còn lại sau khi bỏ tên đội, để không coi một phần tên đội là tên người. */
export function stripTeamNames(text: string): string {
  return TEAM_PATTERNS.reduce((rest, { pattern }) => rest.replace(pattern, " | "), text);
}
