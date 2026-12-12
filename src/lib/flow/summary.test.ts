import { describe, expect, it } from "vitest";
import { CARD_ORDER, CARD_TITLES, type CardId, type CardState, type CardView, type Issue } from "./model";
import { summarizeFlow } from "./summary";

const cardsWith = (states: Partial<Record<CardId, CardState>>): Record<CardId, CardView> =>
  Object.fromEntries(
    CARD_ORDER.map((id) => [id, { id, title: CARD_TITLES[id], state: states[id] ?? "done", subtitle: "", ai: null, metrics: [], chips: [], links: [] } satisfies CardView]),
  ) as unknown as Record<CardId, CardView>;

describe("summarizeFlow", () => {
  it("mọi bước xong → báo đã xong, bỏ bước Xu hướng", () => {
    const summary = summarizeFlow(cardsWith({}), []);
    expect(summary.headline).toBe("Đã xong mọi bước");
    expect(summary.tone).toBe("ok");
    expect(summary.steps.map((s) => s.id)).not.toContain("trends");
  });

  it("có bước lỗi → nêu đúng bước lỗi đầu tiên", () => {
    const summary = summarizeFlow(cardsWith({ images: "wait", video: "error", long: "wait" }), []);
    expect(summary.headline).toBe("Lỗi ở bước Dựng video");
    expect(summary.tone).toBe("bad");
  });

  it("đang chạy → nêu bước đang chạy và tiến độ nếu có", () => {
    const cards = cardsWith({ tts: "run", images: "wait" });
    cards.tts.progress = 0.4;
    const summary = summarizeFlow(cards, []);
    expect(summary.headline).toBe("Đang làm: Giọng đọc");
    expect(summary.steps.find((s) => s.id === "tts")?.label).toBe("Đang chạy 40%");
    expect(summary.tone).toBe("run");
  });

  it("chưa chạy bước nào, còn bước chờ → nêu bước chờ đầu tiên", () => {
    const summary = summarizeFlow(cardsWith({ seo: "wait", tts: "wait" }), []);
    expect(summary.headline).toBe("Đang chờ: SEO & Thumbnail");
    expect(summary.tone).toBe("wait");
  });

  it("bước bỏ qua không làm headline thành chờ", () => {
    const summary = summarizeFlow(cardsWith({ i2v: "skip", short: "skip" }), []);
    expect(summary.headline).toBe("Đã xong mọi bước");
  });

  it("chờ quota được tính là chờ, giữ nhãn quota", () => {
    const summary = summarizeFlow(cardsWith({ video: "quota" }), []);
    expect(summary.headline).toBe("Đang chờ: Dựng video");
    expect(summary.steps.find((s) => s.id === "video")?.label).toBe("Chờ quota");
  });

  it("chuyển nguyên issue; lỗi lên trước cảnh báo", () => {
    const issues: Issue[] = [{ tone: "warn", text: "a", card: "seo" }, { tone: "error", text: "b", card: "video" }];
    expect(summarizeFlow(cardsWith({}), issues).issues.map((i) => i.text)).toEqual(["b", "a"]);
  });
});
