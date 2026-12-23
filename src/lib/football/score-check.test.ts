import { describe, expect, it } from "vitest";
import { result } from "../../../tests/fixtures/football-script";
import { scoreIssues } from "./score-check";

const RESULTS = [
  result({ home: "Arsenal", away: "Chelsea", homeScore: 2, awayScore: 1, id: 1 }),
  result({ home: "Everton", away: "Liverpool", homeScore: 2, awayScore: 2, id: 2 }),
  result({ home: "Man Utd", away: "Spurs", homeScore: 3, awayScore: 0, id: 3 }),
  result({ home: "Fulham", away: "Brentford", homeScore: 0, awayScore: 0, id: 4 }),
];

const rejected = (text: string) => scoreIssues({ text, results: RESULTS }).map((issue) => issue.quote);

describe("AC-4 tỉ số đúng nguồn FPL", () => {
  it.each([
    "Arsenal thắng Chelsea 2-1.",
    "Arsenal đánh bại Chelsea với tỉ số hai một.",
    "Chelsea thua Arsenal 1-2.",
    "Chelsea thua 2-1 trước Arsenal.",
    "Chelsea bị Arsenal đánh bại 2-1.",
    "Chelsea bị đánh bại 1-2 bởi Arsenal.",
    "Arsenal 2-1 Chelsea.",
    "Chiến thắng 2-1 trước Chelsea giúp Arsenal giữ nhịp.",
    "Everton hòa Liverpool 2 đều.",
    "Everton và Liverpool chia điểm hai đều.",
    "Man Utd thắng Spurs ba không.",
    "M.U. thắng Tottenham 3-0.",
    "Manchester United thắng Tottenham ba bàn không gỡ.",
    "Fulham hòa Brentford không bàn thắng.",
    "Arsenal thắng Chelsea 2-1, còn Everton hòa Liverpool 2-2.",
  ])("nhận câu đúng: %s", (text) => {
    expect(rejected(text)).toEqual([]);
  });

  it.each([
    "Chelsea thắng Arsenal 2-1.",
    "Arsenal thắng Chelsea 1-2 trên sân nhà, à không, Chelsea thắng Arsenal hai một.",
    "Arsenal thua Chelsea 1-2.",
    "Chelsea đánh bại Arsenal hai một.",
    "Chelsea 2-1 Arsenal.",
    "Arsenal thắng Chelsea 3-1.",
    "Arsenal hòa Chelsea 2-2.",
    "Arsenal thắng Chelsea ba không.",
    "Everton hòa Liverpool 1 đều.",
    "Arsenal bị Chelsea đánh bại 1-2.",
  ])("bắt tỉ số sai chiều hoặc sai số: %s", (text) => {
    expect(rejected(text)).toEqual([text]);
  });

  it.each([
    "Real Madrid thắng Barcelona 2-1.",
    "Bayern hòa Dortmund hai đều.",
    "Arsenal thắng 2-1 ở trận đêm qua.",
    "Họ thắng hai một.",
    "Arsenal thắng Wolves 2-1.",
    "Trận Arsenal gặp Chelsea kết thúc 3-1 ngày hôm qua.",
  ])("giải ngoài FPL hoặc không đủ hai đội là lỗi: %s", (text) => {
    expect(rejected(text)).toEqual([text]);
  });

  it.each([
    "Arsenal chơi sơ đồ 4-3-3 quen thuộc.",
    "Chelsea đổi sang 4-2-3-1.",
    "Arsenal muốn mua 2-3 tân binh.",
    "Cầu thủ 20-23 tuổi đang lên.",
    "Lịch đá ngày 23-12 rất dày.",
    "Trận Arsenal gặp Chelsea lúc 20:00 tối nay.",
    "Vòng 17-18 sẽ quyết định nhiều thứ.",
    "Cả hai đều muốn thắng.",
    "Arsenal và Chelsea, cả hai đều tự tin.",
    "Một hai ngày tới sẽ rõ.",
    "Arsenal tạo một không khí sôi động.",
    "Anh đã mười hai lần dự giải.",
    "Mùa 2026-27 còn dài.",
    "Đội U23 tập trung.",
    "Thương vụ giá 40-50 triệu bảng.",
  ])("không nhầm đội hình, tuổi, ngày, vòng: %s", (text) => {
    expect(rejected(text)).toEqual([]);
  });

  it("chỉ trả câu sai, giữ nguyên văn để vá", () => {
    const text = "Mở màn đêm qua. Chelsea thắng Arsenal 2-1. Khán giả bất ngờ.";

    const expected = expect.objectContaining({ quote: "Chelsea thắng Arsenal 2-1.", fix: "Arsenal thắng Chelsea 2-1." });

    expect(scoreIssues({ text, results: RESULTS })).toEqual([expected]);
  });
});
