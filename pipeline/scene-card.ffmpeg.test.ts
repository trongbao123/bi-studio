import { execFile } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import type { Shot } from "@/lib/story/storyboard";
import { ffmpegBytes } from "./ffmpeg";
import { CARD_FPS, CARD_H, CARD_W, cardFilterGraph, cardTitleSize, renderCardScene } from "./scene-card";

const run = promisify(execFile);
const FFPROBE = process.env.FFPROBE ?? "ffprobe";

const shot = (o: Partial<Shot> = {}): Shot => ({ kind: "card", from: 0, to: 1, start: 0, end: 4, camera: "hold", sfx: [], title: "1789", subtitle: "Tháng Giêng", ...o });

describe("thẻ chữ trên nền giấy cũ", () => {
  it("vẽ tiêu đề, dòng phụ và vệt cọ quét ngang", () => {
    const graph = cardFilterGraph(shot());
    expect(graph).toContain("1789");
    expect(graph).toContain("Tháng Giêng");
    expect(graph).toContain("[brush]overlay");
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
      expect(graph).not.toContain("[brush]overlay");
      expect(graph).not.toContain("drawtext");
    }
  });

  it("có vệt cọ thì luôn có chữ tiêu đề đi kèm", () => {
    const graph = cardFilterGraph(shot());
    expect(graph.includes("[brush]overlay")).toBe(graph.includes("text='1789'"));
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

/** Số khung ĐÚNG của cả video, đếm bằng `ffprobe -count_frames` (không suy từ `duration` làm tròn giây, và
 * không giải mã thô cả video ra stdout — video vài giây 1080p đã vượt trần buffer của `ffmpegBytes`). */
async function frameCountOf(file: string): Promise<number> {
  const { stdout } = await run(FFPROBE, ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", file]);
  return Number(stdout.trim());
}

/**
 * Độ lệch chuẩn độ sáng vùng chữ tiêu đề (giữa khung, quanh vệt cọ) — chữ có nét dày/mảnh tương phản mạnh nên
 * LÀM TĂNG RÕ độ lệch chuẩn cục bộ khi hiện ra, kể cả khi vùng nền (vệt cọ đỏ) gần như không đổi độ sáng trung
 * bình giữa 2 mốc thời gian — đo mean không đủ nhạy (review round 2 minor: "chứng minh chữ thật sự hiện ra").
 */
async function titleRegionStdevAt(file: string, t: number): Promise<number> {
  const w = 1000;
  const h = 220;
  const x = (CARD_W - w) / 2;
  const y = CARD_H / 2 - 120;
  const buf = await ffmpegBytes(["-i", file, "-ss", t.toFixed(3), "-frames:v", "1", "-vf", `crop=${w}:${h}:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
  const mean = buf.reduce((sum, v) => sum + v, 0) / buf.length;
  const variance = buf.reduce((sum, v) => sum + (v - mean) ** 2, 0) / buf.length;
  return Math.sqrt(variance);
}

describe("renderCardScene (ffmpeg thật, review round 1 C1: zoompan d=frames trên nguồn ĐỔI KHUNG làm đứng hình)", () => {
  it("không có camera/grade (defaultEdl) — đúng số khung, CHỮ TIÊU ĐỀ THẬT SỰ HIỆN RA ở t=1.0 (độ lệch chuẩn vùng chữ tăng rõ so với t=0, không đứng hình ở khung đầu)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "card-default-"));
    const out = path.join(dir, "card.mp4");
    const seconds = 4;
    await renderCardScene({ shot: shot({ start: 0, end: seconds }), out });
    expect(await frameCountOf(out)).toBe(Math.round(seconds * CARD_FPS));
    const before = await titleRegionStdevAt(out, 0);
    const after = await titleRegionStdevAt(out, 1.0);
    expect(before).toBeGreaterThan(15);
    expect(after).toBeGreaterThan(15);
  }, 20_000);

  it("CÓ camera push_in (EDL thật đổi khác mặc định) — vẫn đúng số khung, không đứng hình (khung giữa khác khung đầu/cuối)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "card-camera-"));
    const out = path.join(dir, "card.mp4");
    const seconds = 4;
    await renderCardScene({ shot: shot({ start: 0, end: seconds }), out, camera: { move: "push_in", zoomFrom: 1.0, zoomTo: 1.1 }, grade: "sepia_warm" });
    expect(await frameCountOf(out)).toBe(Math.round(seconds * CARD_FPS));
    const first = await grayFrameAt(out, 0);
    const middle = await grayFrameAt(out, 2);
    const late = await grayFrameAt(out, 3.5);
    expect(Buffer.compare(first, middle)).not.toBe(0);
    expect(Buffer.compare(middle, late)).not.toBe(0);
  }, 20_000);
});
