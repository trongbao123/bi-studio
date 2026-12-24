import { describe, expect, it } from "vitest";
import { MetricTone } from "@/lib/studio/enums/MetricTone.enum";
import { HubWaitKind } from "./enums/HubWaitKind.enum";
import { hubCard } from "./__tests__/hub-fixture";
import { toHubItems, type HubWait } from "./hub-model";
import { describeRow, hubTitle, summaryText, youtubeIdOf } from "./hub-row";
import type { HubCard } from "@/lib/studio";

const NOW = new Date("2026-12-23T14:00:00Z");

function rowOf({ wait, ...change }: Partial<HubCard> & { wait?: HubWait }) {
  const waits = new Map(wait ? [[1, wait]] : []);
  const [item] = toHubItems({ cards: [hubCard(change)], waits });

  return describeRow({ item, now: NOW, doctor: 79, insight: undefined, views: undefined });
}

describe("tiêu đề và ảnh", () => {
  it("ưu tiên tiêu đề video đã duyệt, chưa có mới dùng tiêu đề chương", () => {
    expect(hubTitle(hubCard({ publishTitle: "Bà Cụ Nói Má Sợ Lắm" }))).toBe("Bà Cụ Nói Má Sợ Lắm");
    expect(hubTitle(hubCard({ publishTitle: null }))).toBe("Chương 40: Hai con trai đẩy lượt nuôi mẹ");
  });

  it("ảnh bìa là thumbnail.jpg; ảnh cảnh không làm bìa, chữ ô lấy từ chữ thumbnail", () => {
    const withCover = rowOf({ hasThumb: true, thumbVersion: 7 });
    const sceneOnly = rowOf({ hasThumb: true, thumbFile: "long-img-1.jpg", thumbVersion: 3, thumbText: "Dâu mắng mẹ" });

    expect(withCover.thumb.src).toBe("/api/videos/1/thumbnail.jpg?v=7");
    expect(sceneOnly.thumb.src).toBeNull();
    expect(sceneOnly.thumb.text).toBe("Dâu mắng mẹ");
  });
});

describe("vướng gì", () => {
  it("AC-7: giữ lại chưa dựng được ghi Kịch bản bị giữ kèm điểm Doctor", () => {
    const row = rowOf({ status: "held" });

    expect(row.why?.text).toBe("Kịch bản bị giữ");
    expect(row.sub).toBe("Doctor 79");
  });

  it("video dựng xong còn lỗi metadata ghi Thẻ chưa đạt", () => {
    const row = rowOf({ status: "held", hasExport: true, metadataPending: true });

    expect(row.why?.text).toBe("Chờ bạn xem");
    expect(row.sub).toBe("Thẻ chưa đạt");
  });

  it("AC-5: chờ vẽ ảnh và chờ chữ hiện đúng nhãn", () => {
    expect(rowOf({ status: "queued", wait: { kind: HubWaitKind.Art, done: 1, total: 5 } }).why?.text).toBe("Chờ vẽ ảnh");
    expect(rowOf({ status: "queued", wait: { kind: HubWaitKind.Art, done: 1, total: 5 } }).sub).toContain("1/5 ảnh");
    expect(rowOf({ status: "queued", wait: { kind: HubWaitKind.Text, done: 0, total: 1 } }).why?.text).toBe("Chờ chữ từ trình duyệt");
  });
});

describe("vướng gì ở video lỗi và Short", () => {
  it("AC-7: lỗi chưa phân loại vẫn hiện nguyên văn lý do trên dòng", () => {
    const row = rowOf({ status: "failed", error: "Chép từ Neon (dữ liệu cũ), không tự render" });

    expect(row.sub).toBe("Chép từ Neon (dữ liệu cũ), không tự render");
  });

  it("AC-7: Short bị giữ vì tải lên lỗi không bị ghi là kịch bản bị giữ", () => {
    const row = rowOf({ status: "held", uploadStatus: "failed", error: "ffmpeg exited", shortClip: { title: "Short", score: null } });

    expect(row.why?.text).toBe("Đang giữ lại");
  });

  it("AC-6: Short đã đăng dùng mã Short để tra lượt xem", () => {
    expect(youtubeIdOf(hubCard({ status: "published", youtubeShortId: "s1" }))).toBe("s1");
    expect(youtubeIdOf(hubCard({ status: "published", youtubeVideoId: "v1", youtubeShortId: "s1" }))).toBe("v1");
    expect(youtubeIdOf(hubCard({ status: "held", youtubeShortId: "s1" }))).toBeNull();
  });
});

describe("bản tin bóng đá", () => {
  const publishBy = new Date(NOW.getTime() + 60 * 60_000);
  const review = { publishBy, expired: false, warnings: ["Tin s5 không được đọc."], nowMs: NOW.getTime() };
  const [item] = toHubItems({ cards: [hubCard({ status: "awaiting_approval", hasExport: true })], waits: new Map() });
  const editionRow = (expired: boolean) => describeRow({ item, now: NOW, doctor: null, insight: undefined, views: undefined, review: { ...review, expired } });

  it("dòng ghi hạn đăng và số cảnh báo; quá hạn thì báo đỏ", () => {
    expect(editionRow(false).why?.text).toBe("Chờ bạn xem");
    expect(editionRow(false).sub).toContain("còn 1 giờ 0 phút · 1 cảnh báo");
    expect(editionRow(true).why).toEqual({ text: "Quá hạn đăng", tone: "bad" });
  });
});

describe("giờ hẹn", () => {
  it("hôm nay ghi giờ, ngày khác thêm ngày/tháng, quá hạn ghi số ngày", () => {
    expect(rowOf({ publishAt: "2026-12-23T16:00:00Z" }).when.text).toBe("23:00 nay");
    expect(rowOf({ publishAt: "2026-12-31T12:00:00Z" }).when.text).toBe("19:00 31/12");
    expect(rowOf({ status: "held", publishAt: "2026-12-20T12:00:00Z" }).when).toEqual({ text: "Quá 3 ngày", isLate: true });
    expect(rowOf({}).when.text).toBe("Chưa hẹn");
  });
});

describe("số liệu đã đăng", () => {
  it("AC-6: tô theo ngưỡng, thiếu số hiện gạch", () => {
    const [item] = toHubItems({ cards: [hubCard({ status: "published", publishAt: "2026-12-21T12:00:00Z" })], waits: new Map() });
    const insight = { channel: "chuyen-doi", views: 74, impressions: null, ctr: 4.2, averageViewPercent: null, min2: 30 };
    const row = describeRow({ item, now: NOW, doctor: null, insight: insight as never, views: undefined });

    expect(row.metrics).toMatchObject({ views: "74", ctr: "4,2%", ctrTone: MetricTone.Good, min2Tone: MetricTone.Low });
    expect(rowOf({ status: "published" }).metrics).toMatchObject({ views: "—", ctr: "—", min2: "—" });
    expect(row.publishedText).toBe("đăng 21/12");
  });
});

describe("câu tóm tắt", () => {
  it("nói số video chờ xem và đang dựng", () => {
    const items = toHubItems({ cards: [hubCard({ id: 1, status: "held", publishAt: "2026-12-23T16:00:00Z" }), hubCard({ id: 2, status: "rendering" })], waits: new Map() });

    expect(summaryText({ items, now: NOW })).toBe("1 video chờ bạn, hẹn đăng 23:00 nay. 1 video đang dựng.");
    expect(summaryText({ items: [], now: NOW })).toBe("Không có video nào chờ bạn.");
  });
});
