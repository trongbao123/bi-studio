import { describe, expect, it } from "vitest";
import { LIFE_TITLE_CUES, LIFE_TITLE_RULE, LIFE_TITLE_MAX_CHARS, lifeTitleCue, lifeTitleOptions, lifeTitleProblems, pickLifeTitle, titleHook } from "./life-title";

describe("đuôi cảm xúc xoay vòng", () => {
  it("lần lượt theo số truyện, không đứng yên một đuôi, an toàn với số âm", () => {
    expect(lifeTitleCue(0)).toBe(LIFE_TITLE_CUES[0]);
    expect(lifeTitleCue(1)).toBe(LIFE_TITLE_CUES[1]);
    expect(lifeTitleCue(LIFE_TITLE_CUES.length)).toBe(LIFE_TITLE_CUES[0]);
    expect(lifeTitleCue(-1)).toBe(LIFE_TITLE_CUES.at(-1));
    expect(new Set(LIFE_TITLE_CUES.map((_, i) => lifeTitleCue(i))).size).toBe(LIFE_TITLE_CUES.length);
  });
});

describe("hook trong 45 ký tự đầu", () => {
  it("cắt ở ranh giới từ", () => {
    const t = "Bà Mẹ 62 Tuổi Bị Con Dâu Đuổi Ra Khỏi Nhà Giữa Đêm Mưa Bàng Hoàng";
    const hook = titleHook(t);
    expect(hook.length).toBeLessThanOrEqual(45);
    expect(t.startsWith(hook)).toBe(true);
    expect(t[hook.length]).toBe(" ");
  });
  it("tiêu đề ngắn giữ nguyên", () => expect(titleHook("Ngắn Thôi")).toBe("Ngắn Thôi"));
});

describe("lifeTitleProblems", () => {
  it("tiêu đề đúng công thức không lỗi", () => {
    expect(lifeTitleProblems("Bà Mẹ 62 Tuổi Bị Con Dâu Đuổi Khỏi Nhà Giữa Đêm, Cái Kết Đẫm Nước Mắt")).toEqual([]);
  });
  it("quá giới hạn ký tự", () => {
    expect(lifeTitleProblems("A".repeat(LIFE_TITLE_MAX_CHARS + 1))).toEqual([expect.stringContaining("dài")]);
  });
  it("lộ kết quả bị bắt (ví dụ audit: trả lại rồi vẫn bị vu oan)", () => {
    expect(lifeTitleProblems("Trả Lại Rồi Vẫn Bị Vu Oan")).toContain("lộ kết quả");
    expect(lifeTitleProblems("Người Cha Cuối Cùng Cũng Được Con Nhận")).toContain("lộ kết quả");
  });
  it("bệnh tật làm vế đầu bị bắt, bệnh ở đuôi thì không", () => {
    expect(lifeTitleProblems("Ung Thư Giai Đoạn Cuối, Người Mẹ Giấu Con 3 Năm")).toContain("bệnh tật làm vế đầu");
    expect(lifeTitleProblems("Mẹ Giấu Con 3 Năm Một Bí Mật Lớn Hơn Cả Ung Thư, Bàng Hoàng")).toEqual([]);
  });
  it("kết bằng câu hỏi đồ vật bị gắn cờ", () => {
    expect(lifeTitleProblems("Chồng Mất, Vợ Mở Hộp Sắt 30 Năm Bên Trong Có Gì?")).toContain("kết bằng câu hỏi đồ vật");
  });
});

describe("phương án tiêu đề", () => {
  it("tiêu đề truyện đứng đầu, bỏ trùng/rỗng, tối đa 3", () => {
    expect(lifeTitleOptions("A", ["B", "a", "", "C", "D"])).toEqual(["A", "B", "C"]);
  });
  it("không có phương án khác → chỉ tiêu đề truyện (giữ hành vi cũ)", () => {
    expect(lifeTitleOptions("A", undefined)).toEqual(["A"]);
    expect(lifeTitleOptions("A", [])).toEqual(["A"]);
  });
});

describe("pickLifeTitle", () => {
  const good1 = "Mẹ 60 Tuổi Bị 3 Con Đùn Đẩy, Cái Kết Đẫm Nước Mắt";
  const good2 = "Bà Lão 70 Tuổi Ngày Nào Cũng Đặt 2 Suất Cơm, Bàng Hoàng";
  const bad = "Trả Lại Rồi Vẫn Bị Vu Oan";

  it("không có điểm: chọn phương án đứng đầu (tiêu đề truyện)", () => {
    expect(pickLifeTitle([{ title: good1, score: null }, { title: good2, score: null }])).toBe(good1);
  });
  it("không có điểm và tiêu đề truyện vi phạm: lấy phương án sạch đầu tiên", () => {
    expect(pickLifeTitle([{ title: bad, score: null }, { title: good2, score: null }])).toBe(good2);
  });
  it("có điểm: lấy điểm cao nhất trong các phương án sạch; hoà thì phương án trước", () => {
    expect(pickLifeTitle([{ title: good1, score: 50 }, { title: good2, score: 70 }])).toBe(good2);
    expect(pickLifeTitle([{ title: good1, score: 60 }, { title: good2, score: 60 }])).toBe(good1);
  });
  it("điểm cao nhất thuộc phương án vi phạm luật thì bị loại", () => {
    expect(pickLifeTitle([{ title: good1, score: 40 }, { title: bad, score: 99 }])).toBe(good1);
  });
  it("tất cả vi phạm thì vẫn chọn được (theo điểm); mảng rỗng → rỗng", () => {
    expect(pickLifeTitle([{ title: bad, score: 10 }, { title: `${bad} Cuối Cùng`, score: 30 }])).toBe(`${bad} Cuối Cùng`);
    expect(pickLifeTitle([])).toBe("");
  });
  it("một phương án duy nhất → giữ nguyên dù có lỗi", () => {
    expect(pickLifeTitle([{ title: bad, score: null }])).toBe(bad);
  });
});

describe("luật tiêu đề theo số liệu kênh 28 ngày (10/12/2026)", () => {
  it("tiêu đề top kênh (71 ký tự) không bị coi là quá dài", () => {
    expect(lifeTitleProblems("Chồng Vừa Mất, Tôi Bàng Hoàng Phát Hiện Bí Mật Đáng Sợ Trong Hộp Sắt Cũ")).toEqual([]);
  });
  it("luật nêu hai họ đề tài được đẩy và cấm vế mơ hồ", () => {
    expect(LIFE_TITLE_RULE).toContain("bị con cái hoặc con dâu đuổi");
    expect(LIFE_TITLE_RULE).toContain("phát hiện bí mật");
    expect(LIFE_TITLE_RULE).toContain("vế mơ hồ");
  });
});
