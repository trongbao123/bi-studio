import { describe, expect, it } from "vitest";
import { CRITIC_PASS_SCORE } from "@/lib/story/editor";
import { LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { doctorVerdict, scriptPassScore, scriptScoreVerdict, shortAxisLabel } from "./chapter-doctor";

describe("doctorVerdict", () => {
  it("từ ngưỡng đạt trở lên → Đạt", () => expect(doctorVerdict(95)).toEqual({ tone: "ok", label: "Đạt" }));
  it("giữa ngưỡng chặn và ngưỡng đạt → Cần xem", () => expect(doctorVerdict(75)).toEqual({ tone: "warn", label: "Cần xem" }));
  it("dưới ngưỡng chặn → Chưa đạt", () => expect(doctorVerdict(69)).toEqual({ tone: "bad", label: "Chưa đạt" }));
});

describe("shortAxisLabel", () => {
  it("rút gọn tên trục dài để vừa ô hẹp trên điện thoại", () => {
    expect(shortAxisLabel("Xung đột và leo thang")).toBe("Leo thang");
    expect(shortAxisLabel("Tính chủ động của nhân vật")).toBe("Chủ động");
  });
  it("tên đã ngắn hoặc chưa biết thì giữ nguyên", () => {
    expect(shortAxisLabel("Cốt truyện")).toBe("Cốt truyện");
    expect(shortAxisLabel("Trục lạ")).toBe("Trục lạ");
  });
});

describe("scriptPassScore — ngưỡng điểm kịch bản theo thể loại, dùng chung trang truyện và trang video", () => {
  it("chuyện đời theo Doctor, lịch sử theo Critic, thể loại khác không có ngưỡng", () => {
    expect(scriptPassScore("life")).toBe(LIFE_DOCTOR_PASS_SCORE);
    expect(scriptPassScore("history")).toBe(CRITIC_PASS_SCORE);
    expect(scriptPassScore(null)).toBeNull();
  });
});

describe("scriptScoreVerdict — một nhãn điểm kịch bản cho trang truyện và trang video", () => {
  it("lịch sử 85 đã qua ngưỡng 75 → Đạt, 74 → Chưa đạt", () => {
    expect(scriptScoreVerdict(85, "history")).toEqual({ tone: "ok", label: "Đạt" });
    expect(scriptScoreVerdict(74, "history")).toEqual({ tone: "bad", label: "Chưa đạt" });
  });
  it("chuyện đời giữ ba mức Doctor (82 là Cần xem, không phải Chưa đạt)", () => {
    expect(scriptScoreVerdict(96, "life")).toEqual({ tone: "ok", label: "Đạt" });
    expect(scriptScoreVerdict(82, "life")).toEqual({ tone: "warn", label: "Cần xem" });
    expect(scriptScoreVerdict(60, "life")).toEqual({ tone: "bad", label: "Chưa đạt" });
  });
  it("kênh không có ngưỡng thì không có nhãn", () => {
    expect(scriptScoreVerdict(90, null)).toBeNull();
  });
});
