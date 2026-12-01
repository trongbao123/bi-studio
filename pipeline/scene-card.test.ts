import { describe, expect, it } from "vitest";
import type { Shot } from "@/lib/story/storyboard";
import { cardFilterGraph, cardTitleSize } from "./scene-card";

const shot = (o: Partial<Shot> = {}): Shot => ({ kind: "card", from: 0, to: 1, start: 0, end: 4, camera: "hold", sfx: [], title: "1789", subtitle: "Tháng Giêng", ...o });

describe("thẻ chữ trên nền giấy cũ", () => {
  it("vẽ tiêu đề, dòng phụ và vệt cọ quét ngang", () => {
    const graph = cardFilterGraph(shot());
    expect(graph).toContain("1789");
    expect(graph).toContain("Tháng Giêng");
    expect(graph).toContain("drawbox");
  });

  it("thoát ký tự đặc biệt để ffmpeg không hiểu nhầm", () => {
    const graph = cardFilterGraph(shot({ title: "Ngày 5: 'Tết'", subtitle: "a\\b" }));
    // Dấu hai chấm phải đi sau dấu thoát; nháy đơn đổi thành nháy cong; dấu chéo ngược nhân đôi.
    expect(graph).toContain("Ngày 5\\:");
    expect(graph).not.toContain("'Tết'");
    expect(graph).toContain("a\\\\b");
  });

  it("không có dòng phụ thì không vẽ dòng phụ", () => {
    expect((cardFilterGraph(shot({ subtitle: undefined })).match(/drawtext/g) ?? []).length).toBe(1);
  });

  it("không có tiêu đề thì KHÔNG vẽ vệt cọ đỏ trơn (lỗi thẻ đỏ trống ở video #10094)", () => {
    for (const title of [undefined, "", "   "]) {
      const graph = cardFilterGraph(shot({ title, subtitle: undefined }));
      expect(graph).not.toContain("drawbox");
      expect(graph).not.toContain("drawtext");
    }
  });

  it("có vệt cọ thì luôn có chữ tiêu đề đi kèm", () => {
    const graph = cardFilterGraph(shot());
    expect(graph.includes("drawbox")).toBe(graph.includes("text='1789'"));
    expect(graph).toContain("text='1789'");
  });

  it("chỉ có dòng phụ thì dòng phụ nằm giữa khung", () => {
    expect(cardFilterGraph(shot({ title: undefined }))).toContain("y=(h-text_h)/2");
  });

  it("tiêu đề dài co cỡ chữ để không tràn khung, ngắn thì giữ nguyên", () => {
    expect(cardTitleSize("1789")).toBe(110);
    expect(cardTitleSize("Quân Thanh bị đánh tan ở Ngọc Hồi và Đống Đa")).toBeLessThan(110);
    expect(cardTitleSize("x".repeat(80)) * 0.62 * 80).toBeLessThanOrEqual(1920 * 0.86);
  });
});
