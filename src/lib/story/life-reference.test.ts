import { describe, expect, it } from "vitest";
import { copiesReferenceTranscript, getLifeReference, lifeReferenceSchema, parseLifeReferenceArg, parseTimedVtt, selectLifeReferenceVideos, type LifeReferenceCandidate } from "./life-reference";

const video = (id: string, patch: Partial<LifeReferenceCandidate> = {}): LifeReferenceCandidate => ({ id, title: "Chuyện đời mẹ chồng nàng dâu", channel: "Ngoài", channelId: "external", views: 100, durationSeconds: 3600, language: "vi", ...patch });

describe("life reference AC-1", () => {
  it("deduplicates, excludes owned/short/non-Vietnamese, sorts by views", () => {
    const videos = [video("a"), video("a"), video("b", { views: 500 }), video("own", { channelId: "mine" }), video("short", { durationSeconds: 1199 }), video("en", { language: "en" })];
    expect(selectLifeReferenceVideos({ candidates: videos, ownChannelIds: ["mine"], count: 15 }).map((v) => v.id)).toEqual(["b", "a"]);
  });
  it("giữ kênh đối thủ cùng ngách dù tên kênh không ghi chữ truyện", () => {
    const candidates = [
      video("small", { title: "Chiếc vé còn trong túi áo", channel: "Tâm Sự Bên Giàn Bầu", channelId: "small" }),
      video("older", { title: "Cánh cửa bếp mở lúc nửa đêm", channel: "Tuổi Già Bên Bờ Giếng", channelId: "older" }),
      video("abroad", { title: "Tấm bưu thiếp gửi nhầm nhà", channel: "Lá Thư Xa Xứ", channelId: "abroad" }),
    ];
    expect(selectLifeReferenceVideos({ candidates, ownChannelIds: [], count: 3 })).toHaveLength(3);
  });
  it("excludes unrelated story genres", () => {
    expect(selectLifeReferenceVideos({ candidates: [video("horror", { title: "Truyện ma đêm khuya" }), video("fantasy", { title: "Truyện tu tiên dài tập" })], ownChannelIds: [], count: 15 })).toEqual([]);
  });
  it.each(["phim", "VTV", "HTV", "tập 8", "full HD", "trailer", "review"])("excludes %s in title or channel", term => {
    const candidates = [video("a", { title: `Truyện audio ${term}` }), video("b", { channel: `Kênh ${term}` })];
    expect(selectLifeReferenceVideos({ candidates, ownChannelIds: [], count: 30 })).toEqual([]);
  });
  it("prefers distinct channels, caps at two and accepts both duration limits", () => {
    const candidates = [video("a"), video("b"), video("c"), video("d", { channelId: "two", durationSeconds: 1200, views: 1 }),
      video("e", { channelId: "three", durationSeconds: 9000, views: 2 }), video("f", { channelId: "four", durationSeconds: 9001 })];
    expect(selectLifeReferenceVideos({ candidates, ownChannelIds: [], count: 30 }).map(v => v.id)).toEqual(["a", "e", "d", "b"]);
  });
  it("rejects malformed command counts", () => {
    expect(parseLifeReferenceArg("lifereference")).toBe(30);
    expect(parseLifeReferenceArg("lifereference:3")).toBe(3);
    expect(parseLifeReferenceArg("lifereference:51")).toBe(51);
    for (const arg of ["lifereference:", "lifereference:0", "lifereference:1.5", "other"]) expect(() => parseLifeReferenceArg(arg)).toThrow();
  });
});

describe("life reference AC-2", () => {
  it("keeps timings and removes rolling caption overlap, markup and headers", () => {
    const vtt = 'WEBVTT\nKind: captions\nLanguage: vi\n\n00:00:01.000 --> 00:00:03.000 align:start\n<c>Xin chào</c>\n\n00:00:03.000 --> 00:00:05.000\nXin chào\ncác bạn &amp; mẹ\n\nNOTE ignored\nmetadata\n';
    expect(parseTimedVtt(vtt)).toEqual([{ startSeconds: 1, endSeconds: 3, text: "Xin chào" }, { startSeconds: 3, endSeconds: 5, text: "các bạn & mẹ" }]);
  });
  it("ignores invalid ranges and plain untimed text", () => {
    expect(parseTimedVtt("WEBVTT\n\n00:00:03.000 --> 00:00:01.000\nbad\n\nuntimed")).toEqual([]);
  });
  it("rejects oversized lessons and missing data", () => {
    expect(lifeReferenceSchema().safeParse({ lesson: "a".repeat(1501), videos: [], scannedAt: new Date().toISOString() }).success).toBe(false);
    expect(lifeReferenceSchema().safeParse(null).success).toBe(false);
  });
});

describe("reference evidence boundaries", () => {
  it("keeps unknown metadata eligible and rejects explicit foreign audio", () => {
    expect(selectLifeReferenceVideos({ candidates: [video("unknown", { language: "unknown" }), video("foreign", { language: "en-US" })], ownChannelIds: [], count: 15 }).map((row) => row.id)).toEqual(["unknown"]);
  });
  it("removes partial rolling caption overlap", () => {
    expect(parseTimedVtt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nA B\n\n00:00:02.000 --> 00:00:03.000\nB C").map((cue) => cue.text)).toEqual(["A B", "C"]);
  });
  it("rejects source copying after case and punctuation normalization", () => {
    const sourceText = "Một hai ba bốn năm sáu bảy tám chín";
    expect(copiesReferenceTranscript({ derived: "MỘT, HAI ba bốn năm sáu bảy tám", sourceText })).toBe(true);
    expect(copiesReferenceTranscript({ derived: "Đặt xung đột sớm", sourceText })).toBe(false);
  });
  it("returns null when no database is configured", async () => {
    const oldDatabase = process.env.DATABASE_URL;
    const oldDb = process.env.DB_URL;
    delete process.env.DATABASE_URL;
    delete process.env.DB_URL;
    try { expect(await getLifeReference()).toBeNull(); }
    finally {
      if (oldDatabase !== undefined) process.env.DATABASE_URL = oldDatabase;
      if (oldDb !== undefined) process.env.DB_URL = oldDb;
    }
  });
});
