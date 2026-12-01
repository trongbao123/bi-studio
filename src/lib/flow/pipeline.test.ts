import { describe, expect, it } from "vitest";
import { buildPipeline, segmentTone, splitMetric } from "./pipeline";
import { CARD_ORDER, CARD_TITLES, type CardId, type CardState, type CardView } from "./model";

const cardsWith = (states: Partial<Record<CardId, CardState>>): Record<CardId, CardView> =>
  Object.fromEntries(
    CARD_ORDER.map((id) => [id, { id, title: CARD_TITLES[id], state: states[id] ?? "done", subtitle: "", ai: null, metrics: [], chips: [], links: [] } satisfies CardView]),
  ) as unknown as Record<CardId, CardView>;

describe("buildPipeline", () => {
  it("giữ đúng thứ tự pipeline: Xu hướng đầu, YouTube cuối", () => {
    const { steps, skipped } = buildPipeline(cardsWith({}));
    expect(steps.map((s) => s.id)).toEqual(CARD_ORDER);
    expect(steps[0].id).toBe("trends");
    expect(steps.at(-1)?.id).toBe("youtube");
    expect(skipped).toEqual([]);
  });

  it("bước bỏ qua rời khỏi hàng chính và gom vào danh sách riêng, vẫn theo thứ tự", () => {
    const { steps, skipped } = buildPipeline(cardsWith({ i2v: "skip", thumbnail: "skip", short: "skip" }));
    expect(skipped.map((s) => s.id)).toEqual(["i2v", "thumbnail", "short"]);
    expect(steps.map((s) => s.id)).toEqual(["trends", "chapter", "seo", "tts", "images", "video", "long", "youtube"]);
  });

  it("mọi thẻ đều nằm đúng một nơi", () => {
    const { steps, skipped } = buildPipeline(cardsWith({ tts: "skip", images: "skip" }));
    expect([...steps, ...skipped].map((s) => s.id).sort()).toEqual([...CARD_ORDER].sort());
  });
});

describe("segmentTone", () => {
  const steps = buildPipeline(cardsWith({ trends: "done", chapter: "done", seo: "run", tts: "wait", images: "wait" })).steps;

  it("tới bước đã xong → done", () => expect(segmentTone(steps, 0)).toBe("done"));
  it("vào bước đang chạy → active", () => expect(segmentTone(steps, 1)).toBe("active"));
  it("tới bước chưa chạy → pending", () => expect(segmentTone(steps, 2)).toBe("pending"));
  it("bước cuối không có đoạn nối", () => expect(segmentTone(steps, steps.length - 1)).toBe("pending"));
});

describe("splitMetric", () => {
  it("tách số lớn và đơn vị", () => expect(splitMetric("6.068 từ")).toEqual({ label: "", big: "6.068", unit: "từ" }));
  it("nhãn đứng trước số", () => expect(splitMetric("Thời lượng 12:30")).toEqual({ label: "Thời lượng", big: "12:30", unit: "" }));
  it("tỉ lệ done/total", () => expect(splitMetric("3/5 ảnh")).toEqual({ label: "", big: "3/5", unit: "ảnh" }));
  it("không có số thì giữ nguyên chuỗi", () => expect(splitMetric("Chưa quét xu hướng")).toEqual({ label: "Chưa quét xu hướng", big: "", unit: "" }));
});
