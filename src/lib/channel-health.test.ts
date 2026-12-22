import { describe, expect, it } from "vitest";
import { channelHealth, combinedHealth } from "./channel-health";
import type { VideoInsight, VideoInsightsSnapshot } from "./video-insights-snapshot";

const NOW = Date.parse("2026-12-14T00:00:00Z");
const MS_PER_DAY = 86_400_000;
const FRESH_AT = NOW - MS_PER_DAY;
const STALE_AT = NOW - 4 * MS_PER_DAY;

function insight(overrides: Partial<VideoInsight>): VideoInsight {
  return { channel: "lich-su", views: null, impressions: null, ctr: null, avgViewPct: null, min2: null, min5: null, at: FRESH_AT, ...overrides };
}

describe("channelHealth", () => {
  it("AC-3: CTR trung bình có trọng số lượt hiển thị", () => {
    const snapshot: VideoInsightsSnapshot = {
      a: insight({ ctr: 10, impressions: 1000 }),
      b: insight({ ctr: 2, impressions: 3000 }),
    };

    const [health] = channelHealth(snapshot, ["lich-su"], NOW);

    expect(health.ctr).toBeCloseTo(4, 5);
  });

  it("AC-3: tổng lượt xem cộng mọi video tươi, kèm số video", () => {
    const snapshot: VideoInsightsSnapshot = { a: insight({ views: 100 }), b: insight({ views: 50 }) };

    const [health] = channelHealth(snapshot, ["lich-su"], NOW);

    expect(health).toMatchObject({ channel: "lich-su", views: 150, videoCount: 2 });
  });

  it("AC-3: videoCount chỉ đếm video có lượt xem được cộng vào tổng", () => {
    const snapshot: VideoInsightsSnapshot = { a: insight({ views: 100 }), b: insight({ views: null, min2: 40 }) };

    const [health] = channelHealth(snapshot, ["lich-su"], NOW);

    expect(health).toMatchObject({ views: 100, videoCount: 1 });
  });

  it("AC-3: entry thiếu impressions bị bỏ khỏi CTR nhưng vẫn cộng lượt xem", () => {
    const snapshot: VideoInsightsSnapshot = {
      a: insight({ ctr: 10, impressions: 1000, views: 10 }),
      b: insight({ ctr: 90, impressions: null, views: 20 }),
      c: insight({ ctr: 90, impressions: 0, views: 5 }),
    };

    const [health] = channelHealth(snapshot, ["lich-su"], NOW);

    expect(health.ctr).toBe(10);
    expect(health.views).toBe(35);
  });

  it("AC-3: '% còn ở phút 2' là trung bình cộng, bỏ null", () => {
    const snapshot: VideoInsightsSnapshot = { a: insight({ min2: 40 }), b: insight({ min2: 60 }), c: insight({ min2: null }) };

    const [health] = channelHealth(snapshot, ["lich-su"], NOW);

    expect(health.min2).toBe(50);
  });

  it("AC-3: entry quá 3 ngày bị loại, đúng 3 ngày vẫn tính", () => {
    const snapshot: VideoInsightsSnapshot = {
      old: insight({ views: 999, at: STALE_AT }),
      edge: insight({ views: 1, at: NOW - 3 * MS_PER_DAY }),
    };

    const [health] = channelHealth(snapshot, ["lich-su"], NOW);

    expect(health).toMatchObject({ views: 1, videoCount: 1 });
  });

  it("AC-3: kênh không có entry thì mọi chỉ số null", () => {
    const [health] = channelHealth({}, ["chuyen-doi"], NOW);

    expect(health).toEqual({ channel: "chuyen-doi", views: null, videoCount: 0, ctr: null, min2: null });
  });

  it("AC-3: entry thiếu kênh (snapshot cũ) hoặc kênh lạ bị bỏ; kết quả theo thứ tự kênh yêu cầu", () => {
    const snapshot: VideoInsightsSnapshot = {
      a: insight({ channel: null, views: 5 }),
      b: insight({ channel: "main", views: 7 }),
      c: insight({ channel: "chuyen-doi", views: 3 }),
    };

    const result = channelHealth(snapshot, ["lich-su", "chuyen-doi"], NOW);

    expect(result.map((health) => [health.channel, health.views])).toEqual([["lich-su", null], ["chuyen-doi", 3]]);
  });
});

describe("combinedHealth", () => {
  it("AC-3: gộp hai kênh thành một số đo — CTR trọng số theo lượt hiển thị chung, lượt xem cộng dồn", () => {
    const snapshot: VideoInsightsSnapshot = {
      a: insight({ channel: "lich-su", views: 100, ctr: 10, impressions: 1000, min2: 40 }),
      b: insight({ channel: "chuyen-doi", views: 50, ctr: 2, impressions: 3000, min2: 50 }),
    };

    const health = combinedHealth(snapshot, ["lich-su", "chuyen-doi"], NOW);

    expect(health).toMatchObject({ channel: "all", views: 150, videoCount: 2, min2: 45 });
    expect(health.ctr).toBeCloseTo(4, 5);
  });

  it("AC-3: chỉ tính kênh được chọn và bỏ bản đồng bộ quá 3 ngày", () => {
    const snapshot: VideoInsightsSnapshot = {
      a: insight({ channel: "lich-su", views: 100 }),
      b: insight({ channel: "chuyen-doi", views: 50 }),
      c: insight({ channel: "lich-su", views: 999, at: STALE_AT }),
    };

    const health = combinedHealth(snapshot, ["lich-su"], NOW);

    expect(health).toMatchObject({ views: 100, videoCount: 1 });
  });

  it("AC-3: không có số liệu nào thì mọi số đo là null, không phải 0", () => {
    const health = combinedHealth({}, ["lich-su", "chuyen-doi"], NOW);

    expect(health).toMatchObject({ views: null, ctr: null, min2: null, videoCount: 0 });
  });
});
