import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Shot } from "@/lib/story/storyboard";
import { duration, ffmpegBytes } from "./ffmpeg";
import { cardFilterGraph, cardTitleSize, renderCardScene } from "./scene-card";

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

/** Khung xám đơn kênh ở giây `t` của video — để so sánh nội dung khung, không chỉ chuỗi filter. */
async function grayFrameAt(file: string, t: number): Promise<Buffer> {
  return ffmpegBytes(["-i", file, "-ss", String(t), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
}

describe("renderCardScene (ffmpeg thật, review round 1 C1: zoompan d=frames trên nguồn ĐỔI KHUNG làm đứng hình)", () => {
  it("không có camera/grade (defaultEdl) — khung giữa khác khung đầu (chữ đã hiện dần), đúng số khung", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "card-default-"));
    const out = path.join(dir, "card.mp4");
    await renderCardScene({ shot: shot({ start: 0, end: 4 }), out });
    expect(await duration(out)).toBeCloseTo(4, 0);
    const first = await grayFrameAt(out, 0);
    const middle = await grayFrameAt(out, 2);
    expect(Buffer.compare(first, middle)).not.toBe(0);
  }, 20_000);

  it("CÓ camera push_in (EDL thật đổi khác mặc định) — vẫn không đứng hình: khung giữa khác khung đầu, đúng số khung", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "card-camera-"));
    const out = path.join(dir, "card.mp4");
    await renderCardScene({ shot: shot({ start: 0, end: 4 }), out, camera: { move: "push_in", zoomFrom: 1.0, zoomTo: 1.1 }, grade: "sepia_warm" });
    expect(await duration(out)).toBeCloseTo(4, 0);
    const first = await grayFrameAt(out, 0);
    const middle = await grayFrameAt(out, 2);
    const late = await grayFrameAt(out, 3.5);
    expect(Buffer.compare(first, middle)).not.toBe(0);
    expect(Buffer.compare(middle, late)).not.toBe(0);
  }, 20_000);
});
