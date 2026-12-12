import { describe, expect, it } from "vitest";
import { CRITIC_PASS_SCORE } from "@/lib/story/editor";
import { LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { doctorVerdict, scriptPassScore, scriptScoreTone, shortAxisLabel } from "./chapter-doctor";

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

describe("scriptScoreTone", () => {
  it("lịch sử 85 đã qua ngưỡng 75 → xanh, không vàng theo ngưỡng Doctor", () => {
    expect(scriptScoreTone(85, "history")).toBe("ok");
    expect(scriptScoreTone(74, "history")).toBe("bad");
  });
  it("chuyện đời giữ ba mức Doctor", () => {
    expect(scriptScoreTone(96, "life")).toBe("ok");
    expect(scriptScoreTone(80, "life")).toBe("warn");
    expect(scriptScoreTone(60, "life")).toBe("bad");
  });
  it("kênh không có ngưỡng thì không tô màu", () => {
    expect(scriptScoreTone(90, null)).toBeNull();
  });
});
