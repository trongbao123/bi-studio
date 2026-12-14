import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Series } from "@/db/schema";
import { lifeOutlinePrompt } from "./life";
import { LIFE_TITLE_HOOK_CHARS, LIFE_TITLE_RECENT_WINDOW, lifeTitleRule, LIFE_TITLE_MAX_CHARS, lifeTitleOptions, lifeTitleProblems, pickLifeTitle, titleHook } from "./life-title";

/** Mẫu tiêu đề dùng cho test (ngắn, không phải lexicon thật). */
const TITLE_LEXICON = {
  "life.title_outcome_patterns": { list: ["vu oan", "cuối cùng", "thì ra", "mới biết", "sự thật là"] },
  "life.title_medical_pattern": { list: ["ung thư"] },
  "life.title_object_tail_pattern": { list: ["có gì\\?$"] },
};

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), ...TITLE_LEXICON });
});

afterEach(() => {
  installPromptPack(buildFixturePack());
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
    expect(lifeTitleRule()).toContain("[life.title_rule]");
    expect(lifeTitleRule()).toContain(String(LIFE_TITLE_MAX_CHARS));
    expect(lifeTitleRule()).toContain(String(LIFE_TITLE_HOOK_CHARS));
  });
});

describe("tiêu đề không còn đuôi cảm xúc cố định", () => {
  const series = { title: "Kênh", bible: "bible", style: "", targetWords: 11000, genre: "Chuyện đời" } as unknown as Series;

  it("luật tiêu đề không liệt kê đuôi để AI xoay vòng, yêu cầu bỏ lửng và giấu chi tiết", () => {
    for (const cue of ["Đẫm Nước Mắt", "Bàng Hoàng", "Ai Nghe Cũng Rơi Nước Mắt"]) expect(lifeTitleRule()).not.toContain(cue);
    expect(lifeTitleRule()).toContain("[life.title_rule]");
  });

  it("prompt dàn ý không gán đuôi cảm xúc cho từng truyện", () => {
    expect(lifeOutlinePrompt(series, [], 3).prompt).not.toContain('đuôi "');
  });
});

describe("tiêu đề so với các tiêu đề gần nhất của kênh (số mẫu và ngày đo ở comment đầu life-title.ts)", () => {
  const recent = [
    "Bà Mẹ 62 Tuổi Bị Con Dâu Đuổi Khỏi Nhà Giữa Đêm, Cái Kết Đẫm Nước Mắt",
    "Chồng Vừa Mất, Vợ Mở Hộp Sắt Sau 30 Năm, Bàng Hoàng",
  ];

  it("trùng đuôi với tiêu đề gần đây bị bắt", () => {
    expect(lifeTitleProblems("Người Cha Bị Chặn Ngoài Cổng Đám Cưới, Cái Kết Đẫm Nước Mắt", recent)).toContain("trùng đuôi với tiêu đề gần đây");
    expect(lifeTitleProblems("Vợ Đọc Tin Nhắn Lạ Trong Máy Chồng, Bàng Hoàng", recent)).toContain("trùng đuôi với tiêu đề gần đây");
  });

  it("trùng khung mở đầu (vai + con số) với tiêu đề gần đây bị bắt, khác số vẫn là cùng khung", () => {
    expect(lifeTitleProblems("Bà Mẹ 70 Tuổi Bị Con Trai Chặn Cửa, Nghẹn Ngào", recent)).toContain("trùng khung mở đầu với tiêu đề gần đây");
  });

  it("tiêu đề mới hẳn → không lỗi; không truyền tiêu đề gần đây → hành vi cũ", () => {
    expect(lifeTitleProblems("Con Dâu Khóa Cửa Phòng Mẹ Chồng, Bà Lặng Lẽ Thu Dọn Một Thứ", recent)).toEqual([]);
    expect(lifeTitleProblems("Bà Mẹ 70 Tuổi Bị Con Trai Chặn Cửa, Cái Kết Đẫm Nước Mắt")).toEqual([]);
  });

  it(`chỉ xét ${LIFE_TITLE_RECENT_WINDOW} tiêu đề cuối`, () => {
    const filler = Array.from({ length: LIFE_TITLE_RECENT_WINDOW }, (_, i) => `Truyện Số ${i} Hoàn Toàn Khác, Kết Thúc Riêng ${i}`);
    expect(lifeTitleProblems("Người Cha Bị Chặn Ngoài Cổng Đám Cưới, Cái Kết Đẫm Nước Mắt", [...recent, ...filler])).toEqual([]);
  });

  it("tiêu đề lộ đáp án bí mật / lý do bị bắt", () => {
    expect(lifeTitleProblems("Bà Mẹ Âm Thầm Bán Nhà, Thì Ra Để Lo Cho Con")).toContain("lộ kết quả");
    expect(lifeTitleProblems("Mới Biết Cha Giấu Bệnh Vì Thương Con")).toContain("lộ kết quả");
    expect(lifeTitleProblems("Sự Thật Là Chồng Đã Có Con Riêng")).toContain("lộ kết quả");
  });

  it("tiêu đề có số tập bị bắt", () => {
    expect(lifeTitleProblems("Mẹ Chồng Bị Đuổi Khỏi Nhà (Tập 3)")).toContain("có số tập");
  });

  it("pickLifeTitle bỏ phương án trùng đuôi khi còn phương án sạch", () => {
    const dup = "Người Cha Bị Chặn Ngoài Cổng Đám Cưới, Cái Kết Đẫm Nước Mắt";
    const fresh = "Con Dâu Khóa Cửa Phòng Mẹ Chồng, Bà Lặng Lẽ Thu Dọn Một Thứ";
    expect(pickLifeTitle([{ title: dup, score: 90 }, { title: fresh, score: 10 }], recent)).toBe(fresh);
  });
});
