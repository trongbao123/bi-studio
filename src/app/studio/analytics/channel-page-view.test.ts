import { describe, expect, it } from "vitest";
import type { ChannelDailyView } from "@/lib/youtube-analytics";
import { ChannelCardStatus } from "./enums/ChannelCardStatus.enum";
import { VideoHighlight } from "./enums/VideoHighlight.enum";
import {
  buildChannelCard, buildVideoGroups, describeMin2Gap, filterVideoGroups, summarizeDailyViews, weekOverWeekPercent,
  type ChannelCardInput, type PublicationInput,
} from "./channel-page-view";

const NOW_MS = Date.parse("2026-12-19T00:00:00Z");

/**
 * Đầu vào thẻ kênh mẫu: kết nối tốt, có số, có video.
 * @param patch - trường cần đổi
 * @returns đầu vào thẻ
 */
function cardInput(patch: Partial<ChannelCardInput>): ChannelCardInput {
  return {
    key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", isDisconnected: false, hours: 550, goalHours: 4000, subs: 19, goalSubs: 1000,
    snapshotError: null, videoCount: 5, daily: null, ...patch,
  };
}

/**
 * Chuỗi lượt xem theo ngày với số cho từng ngày.
 * @param views - lượt xem từng ngày, theo thứ tự
 * @returns các điểm ngày tăng dần từ 2026-12-01
 */
function dailyOf(views: number[]): ChannelDailyView[] {
  return views.map((value, index) => ({ day: `2026-12-${String(index + 1).padStart(2, "0")}`, views: value }));
}

/**
 * Bản đăng mẫu.
 * @param patch - trường cần đổi
 * @returns đầu vào bản đăng
 */
function publication(patch: Partial<PublicationInput> & { id: string }): PublicationInput {
  return {
    episodeId: 1, title: `Video ${patch.id}`, channel: "chuyen-doi", isShort: false, publishAt: "2026-12-01T00:00:00Z",
    views: 100, ctr: null, min2: null, insight: null, ...patch,
  };
}

const CHANNELS = [{ key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng" }, { key: "lich-su", name: "Sử Ký Kể Chuyện" }];

describe("buildChannelCard", () => {
  it("AC-4: mất kết nối thắng cả trạng thái chưa có video, thay thanh bằng nút kết nối lại", () => {
    const card = buildChannelCard(cardInput({ isDisconnected: true, videoCount: 0 }));

    expect(card.status).toBe(ChannelCardStatus.Offline);
    expect(card.sentence).toBe("Cần cấp lại quyền xem số liệu YouTube.");
    expect(card.reconnectHref).toBe("/api/youtube/connect?channel=chuyen-doi");
    expect(card.daily).toBeNull();
  });

  it("AC-9: kênh 0 video có câu hướng dẫn, vẫn giữ hai số thật, không biểu đồ", () => {
    const card = buildChannelCard(cardInput({ videoCount: 0, hours: 0, subs: 1, daily: dailyOf([1, 2, 3]) }));

    expect(card.status).toBe(ChannelCardStatus.NoVideo);
    expect(card.sentence).toBe("Chưa có video nào được đăng. Duyệt các video đang chờ để kênh bắt đầu có người xem.");
    expect(card.hours).toBe(0);
    expect(card.subs).toBe(1);
    expect(card.daily).toBeNull();
    expect(card.reconnectHref).toBeNull();
  });

  it("AC-11: giờ xem và đăng ký đều null → câu chưa có số liệu, hai thanh 0%, không số 0 giả", () => {
    const card = buildChannelCard(cardInput({ hours: null, subs: null }));

    expect(card.sentence).toBe("Chưa có số liệu giờ xem và người đăng ký.");
    expect(card.hours).toBeNull();
    expect(card.subs).toBeNull();
    expect(card.hoursPercent).toBe(0);
  });

  it("AC-11: sau kết nối lại giờ xem còn null mà đăng ký có số → câu không coi giờ xem là 0", () => {
    const card = buildChannelCard(cardInput({ hours: null, subs: 19 }));

    expect(card.sentence).toBe("Còn thiếu 981 người đăng ký tới mốc kiếm tiền; chưa có số giờ xem.");
    expect(card.sentence).not.toContain("4.000");
    expect(card.hours).toBeNull();
  });

  it("AC-4: chưa đọc được giờ xem vì lỗi đồng bộ → câu giải thích của snapshot, không ô trống", () => {
    const card = buildChannelCard(cardInput({ hours: null, snapshotError: "Chưa đọc được giờ xem — thử lại ở lượt đồng bộ sau." }));

    expect(card.sentence).toContain("Chưa đọc được giờ xem");
    expect(card.status).toBe(ChannelCardStatus.Watching);
  });

  it("AC-2: có ≥14 ngày và tuần này hơn tuần trước → Đang lên, câu nêu phần trăm", () => {
    const card = buildChannelCard(cardInput({ daily: dailyOf([...Array(7).fill(10), ...Array(7).fill(20)]) }));

    expect(card.status).toBe(ChannelCardStatus.Rising);
    expect(card.sentence).toContain("Còn thiếu");
    expect(card.sentence).toContain("cao hơn tuần trước 100%");
    expect(card.daily?.total).toBe(210);
  });

  it("AC-2: tuần này kém tuần trước → Đang chậm lại", () => {
    const card = buildChannelCard(cardInput({ daily: dailyOf([...Array(7).fill(10), ...Array(7).fill(5)]) }));

    expect(card.status).toBe(ChannelCardStatus.Slowing);
    expect(card.sentence).toContain("thấp hơn tuần trước 50%");
  });

  it("tuần trước 0 lượt (chia 0) → không mệnh đề xu hướng, Đang theo dõi, vẫn vẽ biểu đồ", () => {
    const card = buildChannelCard(cardInput({ daily: dailyOf([...Array(7).fill(0), ...Array(7).fill(20)]) }));

    expect(card.status).toBe(ChannelCardStatus.Watching);
    expect(card.sentence).not.toContain("tuần trước");
    expect(card.daily).not.toBeNull();
  });

  it("AC-2: daily null (đọc lỗi hoặc snapshot cũ) → Đang theo dõi và không biểu đồ", () => {
    expect(buildChannelCard(cardInput({ daily: null })).daily).toBeNull();
    expect(buildChannelCard(cardInput({ daily: undefined })).status).toBe(ChannelCardStatus.Watching);
  });
});

describe("weekOverWeekPercent", () => {
  it("dưới 14 điểm → null", () => {
    expect(weekOverWeekPercent(dailyOf(Array(13).fill(5)))).toBeNull();
  });

  it("so 7 ngày cuối với 7 ngày liền trước, làm tròn", () => {
    expect(weekOverWeekPercent(dailyOf([...Array(7).fill(3), ...Array(7).fill(4)]))).toBe(33);
  });
});

describe("weekOverWeekPercent theo ngày lịch", () => {
  it("đủ 14 ngày liền → so đúng 7 ngày cuối với 7 ngày trước đó", () => {
    expect(weekOverWeekPercent(dailyOf([...Array(7).fill(10), ...Array(7).fill(20)]))).toBe(100);
  });

  it("thiếu một ngày giữa chuỗi (14 điểm nhưng trải 15 ngày) → không bịa, null", () => {
    const withGap = dailyOf(Array(15).fill(5)).filter((point) => point.day !== "2026-12-08");

    expect(withGap).toHaveLength(14);
    expect(weekOverWeekPercent(withGap)).toBeNull();
  });

  it("chuỗi dài hơn 14 ngày nhưng thiếu ngày trong 14 ngày cuối → null", () => {
    const withGap = dailyOf(Array(20).fill(5)).filter((point) => point.day !== "2026-12-18");

    expect(weekOverWeekPercent(withGap)).toBeNull();
  });

  it("chuỗi dài hơn 14 ngày, đủ 14 ngày cuối → chỉ lấy 14 ngày cuối theo lịch", () => {
    const series = dailyOf([...Array(6).fill(999), ...Array(7).fill(10), ...Array(7).fill(15)]);

    expect(weekOverWeekPercent(series)).toBe(50);
  });
});

describe("summarizeDailyViews", () => {
  it("AC-2: tổng, đỉnh làm tròn lên bội 10, ba mốc trục dọc và nhãn ngày cắt chuỗi", () => {
    const summary = summarizeDailyViews(dailyOf(Array.from({ length: 28 }, (_, index) => (index === 10 ? 43 : 1))));

    expect(summary.total).toBe(43 + 27);
    expect(summary.axisTop).toBe(50);
    expect(summary.yTicks).toEqual([50, 25, 0]);
    expect(summary.points).toHaveLength(28);
    expect(summary.xLabels.map((label) => label.text)).toEqual(["1/12", "8/12", "15/12", "21/12", "28/12"]);
  });

  it("toàn 0 lượt → trục 10, không NaN", () => {
    const summary = summarizeDailyViews(dailyOf([0, 0, 0]));

    expect(summary.axisTop).toBe(10);
    expect(summary.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
  });

  it("một điểm → một nhãn, nằm giữa", () => {
    const summary = summarizeDailyViews(dailyOf([5]));

    expect(summary.xLabels).toEqual([{ text: "1/12", x: 50 }]);
    expect(summary.points).toEqual([{ x: 50, y: 50 }]);
  });
});

describe("describeMin2Gap", () => {
  it("AC-12: thiếu số của video hoặc của kênh → null", () => {
    expect(describeMin2Gap(null, 50)).toBeNull();
    expect(describeMin2Gap(50, null)).toBeNull();
  });

  it("lệch dưới 5 điểm → ngang mức chung; từ 5 điểm → nêu chiều và số điểm", () => {
    expect(describeMin2Gap(54.9, 50)).toBe("ngang mức chung");
    expect(describeMin2Gap(55, 50)).toBe("cao hơn mức chung 5 điểm");
    expect(describeMin2Gap(38, 50)).toBe("thấp hơn mức chung 12 điểm");
  });
});

describe("buildVideoGroups", () => {
  const publications = [
    publication({ id: "A", episodeId: 1, views: 500, publishAt: "2026-12-01T00:00:00Z", min2: 60, insight: "Mở đầu giữ người xem tốt." }),
    publication({ id: "B", episodeId: 2, views: 100, publishAt: "2026-12-02T00:00:00Z", min2: 40 }),
    publication({ id: "C", episodeId: 3, views: 9000, isShort: true, publishAt: "2026-12-10T00:00:00Z" }),
    publication({ id: "D", episodeId: 4, views: null, publishAt: "2026-12-18T00:00:00Z" }),
    publication({ id: "E", episodeId: 5, views: 100, publishAt: "2026-12-17T00:00:00Z" }),
  ];
  const groups = buildVideoGroups({ channels: CHANNELS, publications, channelMin2: { "chuyen-doi": 50, "lich-su": null }, nowMs: NOW_MS });
  const doi = groups[0];

  it("AC-3: nhóm theo kênh đang chạy, xếp lượt xem giảm dần, chưa có số xuống cuối, hoà thì đăng mới trước", () => {
    expect(groups.map((group) => group.channel)).toEqual(["chuyen-doi", "lich-su"]);
    expect(doi.rows.map((row) => row.id)).toEqual(["C", "A", "E", "B", "D"]);
  });

  it("AC-3: nhãn Kéo kênh lên/lùi khớp pickBestVideo/pickWorstVideo; Short và video dưới 7 ngày không nhận nhãn lùi", () => {
    const highlights = Object.fromEntries(doi.rows.map((row) => [row.id, row.highlight]));

    expect(highlights).toEqual({ C: null, A: VideoHighlight.Best, E: null, B: VideoHighlight.Worst, D: null });
  });

  it("AC-3: video 0 lượt xem hoặc chưa có ngày đăng không nhận nhãn Kéo kênh lên/lùi", () => {
    const zeroGroups = buildVideoGroups({
      channels: CHANNELS, channelMin2: {}, nowMs: NOW_MS,
      publications: [
        publication({ id: "Z0", views: 0, publishAt: "2026-11-01T00:00:00Z" }),
        publication({ id: "ND", views: 500, publishAt: null }),
        publication({ id: "OK", views: 100, publishAt: "2026-11-02T00:00:00Z" }),
      ],
    });
    const highlights = Object.fromEntries(zeroGroups[0].rows.map((row) => [row.id, row.highlight]));

    expect(highlights).toEqual({ ND: null, OK: VideoHighlight.Best, Z0: null });
  });

  it("AC-3, AC-12: giữ chân so với mức chung, nhận định, ngày đăng theo giờ Việt Nam; thiếu số → null", () => {
    const rowA = doi.rows.find((row) => row.id === "A");
    const rowD = doi.rows.find((row) => row.id === "D");

    expect(rowA).toMatchObject({ min2: 60, min2Gap: "cao hơn mức chung 10 điểm", insight: "Mở đầu giữ người xem tốt.", publishedLabel: "1/12/2026", episodeId: 1 });
    expect(rowD).toMatchObject({ views: null, min2: null, min2Gap: null, insight: null });
  });

  it("AC-9: kênh không có video → nhóm rỗng kèm đường dẫn video đang chờ duyệt của đúng kênh", () => {
    const empty = groups[1];

    expect(empty.rows).toEqual([]);
    expect(empty.totalCount).toBe(0);
    expect(empty.pendingHref).toBe("/stories?channel=lich-su&view=table");
  });

  it("bản đăng của kênh đã dừng không vào nhóm nào", () => {
    const stray = buildVideoGroups({ channels: CHANNELS, publications: [publication({ id: "Z", channel: "main" })], channelMin2: {}, nowMs: NOW_MS });

    expect(stray.flatMap((group) => group.rows)).toEqual([]);
  });
});

describe("filterVideoGroups", () => {
  const groups = buildVideoGroups({
    channels: CHANNELS, channelMin2: {}, nowMs: NOW_MS,
    publications: [publication({ id: "L", views: 10 }), publication({ id: "S", views: 5, isShort: true }), publication({ id: "X", channel: "lich-su", isShort: true })],
  });

  it("mặc định ẩn Short; bật công tắc thì hiện đủ", () => {
    const hidden = filterVideoGroups({ groups, channel: null, withShorts: false });
    const shown = filterVideoGroups({ groups, channel: null, withShorts: true });

    expect(hidden.groups[0].rows.map((row) => row.id)).toEqual(["L"]);
    expect(shown.groups[0].rows.map((row) => row.id)).toEqual(["L", "S"]);
    expect(shown.isEmpty).toBe(false);
  });

  it("chọn một kênh → chỉ nhóm của kênh đó", () => {
    expect(filterVideoGroups({ groups, channel: "lich-su", withShorts: true }).groups.map((group) => group.channel)).toEqual(["lich-su"]);
  });

  it("AC-10: lọc ra không còn dòng nào (dù kênh có video) → isEmpty", () => {
    expect(filterVideoGroups({ groups, channel: "lich-su", withShorts: false }).isEmpty).toBe(true);
  });

  it("AC-9: kênh không có video nào thì không tính là lọc rỗng", () => {
    const none = buildVideoGroups({ channels: CHANNELS, publications: [], channelMin2: {}, nowMs: NOW_MS });

    expect(filterVideoGroups({ groups: none, channel: null, withShorts: false }).isEmpty).toBe(false);
  });
});
