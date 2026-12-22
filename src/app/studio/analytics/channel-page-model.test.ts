import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: vi.fn() }));

import type { VideoMeta } from "@/db/schema";
import type { VideoInsight } from "@/lib/video-insights-snapshot";
import { ChannelCardStatus } from "./enums/ChannelCardStatus.enum";
import { diagnosisKey, type PublicationDiagnosis } from "./analyst-report";
import { buildChannelPageModel, type ChannelPageSources, type EpisodeRow } from "./channel-page-model";

const NOW_MS = Date.parse("2026-12-19T00:00:00Z");
const DOI = { key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", youtubeId: "UC-doi" };
const SU = { key: "lich-su", name: "Sử Ký Kể Chuyện", youtubeId: "UC-su" };

/**
 * Tập đã đăng mẫu: video dài và (tuỳ chọn) meta kèm Short.
 * @param patch - trường cần đổi
 * @returns dòng tập
 */
function episode(patch: Partial<EpisodeRow> & { id: number; long: string | null }): EpisodeRow {
  return {
    title: `Tập ${patch.id}`, channel: "chuyen-doi", url: null, short: null, meta: null, durationSec: 600,
    publishAt: new Date("2026-12-01T00:00:00Z"), ...patch,
  };
}

/**
 * Số đo insights mẫu của một video.
 * @param patch - trường cần đổi
 * @returns số đo
 */
function insightOf(patch: Partial<VideoInsight>): VideoInsight {
  return { channel: "chuyen-doi", views: null, impressions: null, ctr: null, avgViewPct: null, min2: null, min5: null, at: NOW_MS, ...patch };
}

/**
 * Nguồn dữ liệu mẫu: 2 kênh nối được, snapshot có số của kênh Chuyện Đời, 1 tập đã đăng.
 * @param patch - phần cần đổi
 * @returns nguồn cho model
 */
function sources(patch: Partial<ChannelPageSources>): ChannelPageSources {
  return {
    channels: [DOI, SU], reconnectKeys: [], goals: { hours: 4000, subs: 1000 }, nowMs: NOW_MS,
    snapshot: { at: NOW_MS, channels: { "chuyen-doi": { progress: { hours: 550, goalHours: 4000, percent: 13.75, reached: false }, reconnect: false, error: null, subscribers: 19, daily: null } } },
    stats: { v1: { views: 900 } },
    insights: { v1: insightOf({ min2: 60 }) },
    episodes: [episode({ id: 7, long: "v1" })],
    diagnoses: new Map<string, PublicationDiagnosis>(),
    ...patch,
  };
}

describe("buildChannelPageModel", () => {
  it("AC-1: mỗi kênh đang chạy một thẻ và một nhóm video, theo thứ tự của danh sách kênh", () => {
    const model = buildChannelPageModel(sources({ episodes: [episode({ id: 9, long: "old", channel: "main" })] }));

    expect(model.cards.map((card) => card.key)).toEqual(["chuyen-doi", "lich-su"]);
    expect(model.groups.map((group) => group.channel)).toEqual(["chuyen-doi", "lich-su"]);
  });

  it("AC-4: mất kết nối do snapshot, do needsReconnect hoặc chưa nối kênh đều ra thẻ Mất kết nối", () => {
    const model = buildChannelPageModel(sources({
      channels: [DOI, { ...SU, youtubeId: null }], reconnectKeys: ["chuyen-doi"],
    }));

    expect(model.cards.map((card) => card.status)).toEqual([ChannelCardStatus.Offline, ChannelCardStatus.Offline]);
    const fromSnapshot = buildChannelPageModel(sources({
      snapshot: { at: NOW_MS, channels: { "chuyen-doi": { progress: null, reconnect: true, error: "Cần quyền YouTube Analytics — kết nối lại kênh." } } },
    }));

    expect(fromSnapshot.cards[0].status).not.toBe(ChannelCardStatus.Offline);
  });

  it("AC-4: snapshot cũ báo reconnect nhưng cờ needsReconnect đã xoá (vừa kết nối lại) → thẻ và dải kết nối hết báo mất kết nối", () => {
    const model = buildChannelPageModel(sources({
      reconnectKeys: [],
      snapshot: { at: NOW_MS, channels: { "chuyen-doi": { progress: null, reconnect: true, error: "Cần quyền YouTube Analytics — kết nối lại kênh." } } },
    }));

    expect(model.cards[0].status).not.toBe(ChannelCardStatus.Offline);
    expect(model.cards[0].reconnectHref).toBeNull();
    expect(model.connections[0].needsConnection).toBe(false);
  });

  it("AC-8: kênh kia chưa có dòng trong snapshot → thẻ vẫn dựng với số trống, thẻ còn lại giữ đủ số", () => {
    const model = buildChannelPageModel(sources({ episodes: [episode({ id: 7, long: "v1" }), episode({ id: 8, long: "v2", channel: "lich-su" })] }));

    expect(model.cards[0]).toMatchObject({ hours: 550, subs: 19 });
    expect(model.cards[1]).toMatchObject({ hours: null, subs: null, sentence: "Chưa có số liệu giờ xem và người đăng ký." });
  });

  it("AC-9: kênh không có bản đăng nào → NoVideo, nhóm rỗng", () => {
    const model = buildChannelPageModel(sources({}));

    expect(model.cards[1].status).toBe(ChannelCardStatus.NoVideo);
    expect(model.groups[1].totalCount).toBe(0);
  });

  it("AC-3: dòng video chỉ nhận MỘT câu nhận định lời thường, không cả báo cáo AI", () => {
    const report = "Video #10090 (kênh chuyen-doi) có CTR 3,2% thấp. Người xem rời ở giây 120.\nNên đổi thumbnail.";
    const diagnoses = new Map<string, PublicationDiagnosis>([[diagnosisKey("chuyen-doi", "v1"), { belowThreshold: false, insight: report, recommendation: null, finishedAt: null }]]);
    const model = buildChannelPageModel(sources({ episodes: [episode({ id: 7, long: "v1" })], diagnoses }));

    expect(model.groups[0].rows[0].insight).toBe("Có tỉ lệ bấm xem 3,2% thấp.");
  });

  it("AC-8: CTR của dòng video lấy từ snapshot insights, thiếu thì null", () => {
    const model = buildChannelPageModel(sources({ insights: { v1: insightOf({ min2: 60, ctr: 3.9 }) }, episodes: [episode({ id: 7, long: "v1" }), episode({ id: 8, long: "v2" })] }));
    const byId = Object.fromEntries(model.groups[0].rows.map((row) => [row.id, row.ctr]));

    expect(byId).toEqual({ v1: 3.9, v2: null });
  });

  it("AC-3: video dài và Short của tập thành các dòng, lượt xem/giữ chân/nhận định gắn đúng id và kênh", () => {
    const meta = { companionShort: { clips: [{ youtubeId: "s1" }] } } as unknown as VideoMeta;
    const diagnoses = new Map<string, PublicationDiagnosis>([
      [diagnosisKey("chuyen-doi", "v1"), { belowThreshold: false, insight: "Mở đầu tốt.", recommendation: null, finishedAt: null }],
      [diagnosisKey("lich-su", "v1"), { belowThreshold: false, insight: "KHÔNG ĐƯỢC LẪN", recommendation: null, finishedAt: null }],
    ]);
    const model = buildChannelPageModel(sources({ episodes: [episode({ id: 7, long: "v1", meta })], diagnoses }));
    const rows = model.groups[0].rows;

    expect(rows.map((row) => [row.id, row.isShort])).toEqual([["v1", false], ["s1", true]]);
    expect(rows[0]).toMatchObject({ views: 900, min2: 60, insight: "Mở đầu tốt.", episodeId: 7 });
    expect(rows[1]).toMatchObject({ views: null, insight: null });
  });

  it("video đăng tay chỉ có link → lấy id từ link; cùng id ở hai dòng DB giữ dòng có tập mới nhất", () => {
    const model = buildChannelPageModel(sources({
      episodes: [episode({ id: 3, long: null, url: "https://youtu.be/abcdefghijk" }), episode({ id: 9, long: "abcdefghijk", title: "Bản mới" })],
    }));

    expect(model.groups[0].rows.map((row) => [row.id, row.title, row.episodeId])).toEqual([["abcdefghijk", "Bản mới", 9]]);
    expect(model.publications.map((publication) => publication.id)).toEqual(["abcdefghijk"]);
  });

  it("giữ chân trung bình kênh dùng cho câu so sánh của từng dòng", () => {
    const model = buildChannelPageModel(sources({
      insights: { v1: insightOf({ min2: 60 }), v2: insightOf({ min2: 40 }) },
      episodes: [episode({ id: 7, long: "v1" }), episode({ id: 8, long: "v2" })],
    }));

    expect(model.groups[0].rows.map((row) => row.min2Gap)).toEqual(["cao hơn mức chung 10 điểm", "thấp hơn mức chung 10 điểm"]);
  });

  it("AC-2: daily của snapshot đi vào thẻ; thiếu daily thì thẻ không biểu đồ", () => {
    const daily = Array.from({ length: 14 }, (_, index) => ({ day: `2026-12-${String(index + 1).padStart(2, "0")}`, views: 5 }));
    const model = buildChannelPageModel(sources({
      snapshot: { at: NOW_MS, channels: { "chuyen-doi": { progress: null, reconnect: false, error: null, subscribers: 1, daily } } },
    }));

    expect(model.cards[0].daily?.total).toBe(70);
    expect(model.cards[1].daily).toBeNull();
  });

  it("Facebook Reels chỉ lấy của kênh lịch sử; kết nối kênh nêu rõ kênh cần kết nối", () => {
    const meta = { companionShort: { clips: [{ title: "Clip", facebookReel: { status: "scheduled", id: "r1" } }] } } as unknown as VideoMeta;
    const model = buildChannelPageModel(sources({
      channels: [DOI, { ...SU, youtubeId: null }],
      episodes: [episode({ id: 5, long: "x1", channel: "lich-su", meta }), episode({ id: 6, long: "x2", meta })],
    }));

    expect(model.reels).toEqual([{ id: "r1", title: "Clip", episodeId: 5 }]);
    expect(model.connections.map((connection) => [connection.key, connection.needsConnection])).toEqual([["chuyen-doi", false], ["lich-su", true]]);
  });
});
