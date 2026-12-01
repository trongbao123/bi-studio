import { describe, expect, it } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import {
  HISTORY_PART_WORDS,
  HISTORY_PILOT,
  historyChapterPrompt,
  historyIsFinalPart,
  isSensitiveTopic,
  pickChapterToWrite,
  historyTopicStatus,
  HISTORY_STATUS_LABEL,
  validateHistoryTopic,
  HISTORY_IVOI_VOICE,
  HISTORY_TEMPO,
  approvalBlockedReason,
  historyScriptComplete,
  topicOutline,
  wikiTitleOf,
  historySetting,
} from "./history";

const series = { id: 1, title: "Sử Ký Kể Chuyện", genre: "Lịch sử", bible: "Kênh lịch sử", style: "" } as Series;
const chapter = { id: 1, number: 1, title: HISTORY_PILOT[0].title, outline: topicOutline(HISTORY_PILOT[0]) } as Chapter;

describe("đề tài kênh lịch sử", () => {
  it("20 đề tài khởi đầu, không đề tài nào nhạy cảm, đều có dòng Wikipedia", () => {
    expect(HISTORY_PILOT).toHaveLength(20);
    for (const t of HISTORY_PILOT) {
      expect(isSensitiveTopic(`${t.title}\n${topicOutline(t)}`)).toBe(false);
      expect(wikiTitleOf(topicOutline(t))).toBe(t.wiki);
    }
    expect(wikiTitleOf(topicOutline(HISTORY_PILOT[0]))).toBe("Battle of Ngọc Hồi-Đống Đa");
    expect(wikiTitleOf("không có")).toBeNull();
  });

  it("lọc đề tài nhạy cảm: sau 1945, biển đảo, biên giới 1979, xung đột hiện đại", () => {
    expect(isSensitiveTopic("Trận Điện Biên Phủ 1954")).toBe(true);
    expect(isSensitiveTopic("Hải chiến Hoàng Sa")).toBe(true);
    expect(isSensitiveTopic("Chiến tranh biên giới 1979")).toBe(true);
    expect(isSensitiveTopic("xung dot Gaza")).toBe(true);
    expect(isSensitiveTopic("Trận Bạch Đằng 1288")).toBe(false);
    expect(isSensitiveTopic("Đắm tàu Titanic 1912")).toBe(false);
  });
});

describe("prompt viết kịch bản lịch sử", () => {
  it("đưa nguyên hồ sơ vào prompt, có luật không hư cấu, không dùng luật hư cấu của chuyện đời", () => {
    const p = historyChapterPrompt(series, chapter, "HỒ SƠ MẪU 938");
    expect(p.prompt).toContain("HỒ SƠ MẪU 938");
    expect(p.prompt).toContain(String(HISTORY_PART_WORDS));
    expect(`${p.system}\n${p.prompt}`).toMatch(/không hư cấu/i);
    expect(p.system).not.toContain("HOÀN TOÀN HƯ CẤU");
  });

  it("lượt cuối khi phần còn thiếu vừa một lượt", () => {
    // Mốc 15.500 từ (~90 phút): còn thiếu ≤ 1,4 lượt (3.500 từ) mới là lượt cuối.
    expect(historyIsFinalPart(13000)).toBe(true);
    expect(historyIsFinalPart(5000)).toBe(false);
  });
});

describe("chọn đề tài để viết", () => {
  it("bỏ qua đề tài 'chờ sửa' (có fact_issues) và chương đã viết", () => {
    const list = [
      { id: 1, status: "draft", factIssues: null },
      { id: 2, status: "outline", factIssues: [{ quote: "x" }] },
      { id: 3, status: "outline", factIssues: null },
    ];
    expect(pickChapterToWrite(list)?.id).toBe(3);
    expect(pickChapterToWrite([{ id: 2, status: "outline", factIssues: [{}] }])).toBeUndefined();
  });
});

describe("sửa sau review đợt 2", () => {
  it("dòng Wikipedia có gạch đầu dòng/khoảng trắng vẫn nhận", () => {
    expect(wikiTitleOf("Mở đầu\n- Wikipedia: Battle of Hastings")).toBe("Battle of Hastings");
    expect(wikiTitleOf("  • Wikipedia: Genghis Khan  ")).toBe("Genghis Khan");
  });
  it("không bắt nhầm từ thường: đại loạn, biến động, số quân 2000", () => {
    expect(isSensitiveTopic("Thiên hạ đại loạn cuối thời Đông Hán")).toBe(false);
    expect(isSensitiveTopic("Thời kỳ biến động của nhà Trần")).toBe(false);
    expect(isSensitiveTopic("2000 kỵ binh vượt sông năm 1288")).toBe(false);
    expect(isSensitiveTopic("Chiến dịch năm 1968 quân đội")).toBe(true);
    expect(isSensitiveTopic("Tranh chấp Biển Đông")).toBe(true);
    expect(isSensitiveTopic("Eo biển Đài Loan")).toBe(true);
  });
  it("kịch bản đã đủ dài (đã viết lượt kết) → coi là xong, không viết tiếp đè sau đoạn kết", () => {
    expect(historyScriptComplete(14000)).toBe(true);
    expect(historyScriptComplete(7000)).toBe(false);
  });
});

describe("trạng thái đề tài trên trang quản lý", () => {
  const ch = (o: Partial<{ status: string; content: string; factIssues: unknown }>) => ({ status: "outline", content: "", factIssues: null, ...o });
  it("ưu tiên: có video > chờ sửa > có kịch bản > đang viết > chưa viết", () => {
    expect(historyTopicStatus(ch({ status: "approved", content: "x" }), true)).toBe("co-video");
    expect(historyTopicStatus(ch({ content: "x", factIssues: [{}] }), false)).toBe("cho-sua");
    expect(historyTopicStatus(ch({ status: "draft", content: "x" }), false)).toBe("co-kich-ban");
    expect(historyTopicStatus(ch({ content: "x" }), false)).toBe("dang-viet");
    expect(historyTopicStatus(ch({}), false)).toBe("chua-viet");
    expect(HISTORY_STATUS_LABEL["cho-sua"]).toBe("Chờ sửa");
  });
});

describe("kiểm đề tài thêm tay", () => {
  it("thiếu tiêu đề / Wikipedia, hoặc nhạy cảm → báo lỗi; hợp lệ → null", () => {
    expect(validateHistoryTopic("Trận Gaugamela", "  ")).toMatch(/Wikipedia/);
    expect(validateHistoryTopic("", "Battle of Gaugamela")).toMatch(/tiêu đề/);
    expect(validateHistoryTopic("Hải chiến Hoàng Sa", "Battle of the Paracel Islands")).toMatch(/nhạy cảm/);
    expect(validateHistoryTopic("Trận Gaugamela", "Battle of Gaugamela")).toBeNull();
  });
});

describe("chặn duyệt kịch bản còn lỗi sự thật", () => {
  it("còn fact_issues → không cho duyệt; hết lỗi → cho", () => {
    expect(approvalBlockedReason({ factIssues: [{}] })).toMatch(/lỗi sự thật/);
    expect(approvalBlockedReason({ factIssues: null })).toBeNull();
  });
});

describe("luật lời kể không nêu tên nguồn tra cứu", () => {
  it("prompt viết cấm nêu Wikipedia/bách khoa/hồ sơ, chỉ cho nêu sử liệu gốc", () => {
    const p = historyChapterPrompt(series, chapter, "HỒ SƠ");
    expect(p.system).toMatch(/KHÔNG nêu tên.*Wikipedia/);
  });
});


describe("giọng kể nhập vai (chủ kênh 21/11/2026)", () => {
  it("prompt có kỹ thuật kể như phim, đặt người nghe vào vai, cấm bình luận sử học, kèm giọng mẫu", () => {
    const { system } = historyChapterPrompt(series, chapter, "HỒ SƠ");
    expect(system).toMatch(/Hãy hình dung/);
    expect(system).toMatch(/máy quay/i);
    expect(system).toMatch(/KHÔNG bình luận sử học/);
    expect(system).toMatch(/GIỌNG MẪU/);
  });
});

describe("giọng đọc kênh lịch sử", () => {
  it("dùng giọng History US của ivoi, nhịp tài liệu (không tăng tốc)", () => {
    expect(HISTORY_IVOI_VOICE).toBe("en_male_history_1");
    expect(HISTORY_TEMPO).toBe(1);
  });
});

describe("bối cảnh đề tài cho AI vẽ ảnh", () => {
  it("ghép tiêu đề, góc kể (bỏ dòng Wikipedia) và mở đầu hồ sơ", () => {
    const setting = historySetting({
      title: "Quang Trung Đại Phá Quân Thanh: Mùa Xuân Năm 1789",
      outline: "Mở ở những ngày Tết.\nWikipedia: Battle of Ngọc Hồi-Đống Đa",
      dossierLead: "The Battle of Ngọc Hồi-Đống Đa   was fought in 1789 between the Tây Sơn and the Qing dynasty.",
    });
    expect(setting).toContain("Mùa Xuân Năm 1789");
    expect(setting).toContain("Mở ở những ngày Tết");
    expect(setting).not.toContain("Wikipedia:");
    expect(setting).toContain("Qing dynasty");
  });

  it("cắt phần mở đầu hồ sơ, thiếu hồ sơ vẫn ra tiêu đề", () => {
    expect(historySetting({ title: "T", outline: "", dossierLead: "x".repeat(5000) }).length).toBeLessThan(600);
    expect(historySetting({ title: "Chỉ tiêu đề", outline: "" })).toBe("Chỉ tiêu đề");
  });
});
