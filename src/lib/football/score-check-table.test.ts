import { describe, expect, it } from "vitest";
import { result } from "../../../tests/fixtures/football-script";
import { scoreIssues } from "./score-check";

const ROWS = [
  { home: "Brentford", homeScore: 1, awayScore: 4, away: "Newcastle" },
  { home: "Leeds", homeScore: 3, awayScore: 0, away: "Fulham" },
  { home: "Man City", homeScore: 2, awayScore: 1, away: "Hull City" },
  { home: "Liverpool", homeScore: 2, awayScore: 1, away: "Spurs" },
  { home: "Nott'm Forest", homeScore: 2, awayScore: 1, away: "Everton" },
  { home: "Sunderland", homeScore: 2, awayScore: 2, away: "Crystal Palace" },
  { home: "Arsenal", homeScore: 3, awayScore: 2, away: "Man Utd" },
  { home: "Chelsea", homeScore: 0, awayScore: 2, away: "Aston Villa" },
];
const RESULTS = ROWS.map((row, id) => result({ ...row, id }));
const flagged = (text: string) => scoreIssues({ text, results: RESULTS }).length > 0;

describe("câu đúng phải được giữ", () => {
  it.each([
    "Arsenal thắng Man Utd 3-2 để bám sát Man City trên bảng xếp hạng.",
    "Đêm qua Aston Villa thắng Chelsea 2-0, kết quả khiến Liverpool hưởng lợi.",
    "Man City thắng Hull City 2-1 và vượt qua Arsenal.",
    "Sunderland hòa Crystal Palace 2-2 sau khi bị dẫn trước.",
    "Sunderland gỡ hòa 2-2 trước Crystal Palace ở phút 90.",
    "Arsenal ngược dòng thắng Man Utd 3-2.",
    "Man Utd để thua Arsenal 2-3.",
    "Man Utd thất thủ 2-3 trước Arsenal.",
    "Liverpool thắng Spurs 2-1, Leeds thắng Fulham 3-0.",
    "Arsenal hạ Man Utd ba hai.",
    "Chelsea thua Aston Villa không hai.",
    "Arsenal thắng Man Utd 3-2 ở vòng 17.",
    "Nottingham Forest thắng Everton 2-1.",
    "Man City thắng Hull City 2-1; họ vẫn đứng đầu.",
    "Chelsea trắng tay, thua Aston Villa 0-2 trên sân nhà.",
    "Arsenal không để tuột chiến thắng, thắng Man Utd 3-2.",
    "Arsenal ghi ba bàn vào lưới Man Utd.",
    "Arsenal thắng Man Utd với cách biệt một bàn.",
  ])("%s", (text) => {
    expect(flagged(text)).toBe(false);
  });
});

describe("không phải tỉ số", () => {
  it.each([
    "Toney ký hợp đồng bốn năm với Man Utd sau khi rời Arsenal.",
    "Chelsea chiêu mộ anh từ Brighton với hợp đồng năm năm.",
    "HAGL thắng Hà Tĩnh, chấm dứt hơn hai năm không thắng đối thủ.",
    "Đây là chiến thắng đầu tiên sau ba năm của đội.",
    "Arsenal và Chelsea cùng muốn có anh trong hai ba năm tới.",
    "Arsenal thắng nhờ hai bàn của Saka.",
    "Man Utd thua năm trong sáu trận dưới thời Pochettino.",
    "Man Utd đã thua 5/6 trận.",
    "Arsenal và Man City cách nhau một hai điểm.",
    "Arsenal gặp Man Utd lúc 2:30 sáng mai.",
    "Đội thắng bốn năm trận liên tiếp.",
    "Kết thúc bốn năm gắn bó, anh chia tay Arsenal.",
    "Chelsea và Arsenal đều đề nghị hợp đồng ba năm.",
    "Anh thắng kiện sau bốn năm.",
    "Đội thua sáu bảy trận rồi.",
    "Chuỗi thua kéo từ 21-12 tới nay khiến Chelsea lo lắng.",
    "Jacintho ghi hai bàn chỉ trong hiệp hai.",
    "Arsenal muốn thắng Man Utd ở lượt về.",
  ])("%s", (text) => {
    expect(flagged(text)).toBe(false);
  });
});

describe("khẳng định sai hoặc không kiểm được phải bị chặn", () => {
  it.each([
    "Arsenal ghi năm bàn vào lưới Man Utd.",
    "Arsenal thắng Man Utd với cách biệt ba bàn.",
    "Man Utd thắng Arsenal đêm qua.",
    "Arsenal đè bẹp Man Utd bằng năm bàn thắng.",
    "Aston Villa thắng Chelsea 2-0 ngay trong hiệp một.",
    "Arsenal dẫn Man Utd 3-2 sau hiệp một.",
    "Mùa trước, Arsenal thắng Man Utd 3-2.",
    "Tối mai Arsenal sẽ thắng Man Utd 3-2.",
    "Arsenal thắng Man Utd trên chấm luân lưu 3-2.",
    "Real Madrid ghi ba bàn, Barcelona chỉ có một.",
    "Real Madrid vùi dập Barcelona bốn sao.",
    "Hà Nội FC thắng 2 bàn trước CAHN.",
    "Tỉ số là hai một.",
    "Real Madrid thắng Barcelona 3 / 1.",
    "Real Madrid thắng Barcelona 3 bàn trắng.",
    "Real Madrid thắng Barcelona hai bàn trắng.",
    "Real Madrid thắng Barcelona ba bàn cho một.",
    "Real Madrid thắng Barcelona mười không.",
    "Real Madrid thắng Barcelona 3 đến 1.",
    "Real Madrid thắng Barcelona 3 − 1.",
    "Real Madrid thắng Barcelona 3‑1.",
    "Arsenal không thắng Man Utd, 3-2 là tỉ số đáng quên.",
    "Leeds thắng Fulham 3-0, Man City thua Hull City 1-2.",
    "Arsenal thắng Man Utd 3-2 trong khi Liverpool thắng Spurs 3-1.",
  ])("%s", (text) => {
    expect(flagged(text)).toBe(true);
  });
});

describe("câu sai có đủ cặp đội được thay bằng câu dựng từ FPL", () => {
  it.each([
    { wrong: "Man Utd thắng Arsenal 3-2.", fix: "Arsenal thắng Man Utd 3-2." },
    { wrong: "Crystal Palace thắng Sunderland 2-1.", fix: "Sunderland hòa Crystal Palace 2-2." },
    { wrong: "Chelsea thắng Aston Villa hai không.", fix: "Aston Villa thắng Chelsea 2-0." },
    { wrong: "Real Madrid thắng Barcelona 3-1.", fix: "" },
  ])("$wrong", ({ wrong, fix }) => {
    expect(scoreIssues({ text: wrong, results: RESULTS }).map((issue) => issue.fix)).toEqual([fix]);
  });
});
