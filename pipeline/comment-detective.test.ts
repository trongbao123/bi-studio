import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rows: [] as object[], where: vi.fn(), saved: vi.fn(), notify: vi.fn(async () => undefined) }));

vi.mock("@/db", () => {
  const query = { from: () => query, innerJoin: () => query, where: async (condition: unknown) => { mocks.where(condition); return mocks.rows; } };

  return { db: () => ({ select: () => query, update: () => ({ set: (patch: unknown) => ({ where: async () => mocks.saved(patch) }) }) }) };
});
vi.mock("@/lib/notify", () => ({ escapeHtml: String, notify: mocks.notify }));
vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: async () => undefined }));
vi.mock("@/lib/youtube", () => ({
  accessToken: async () => "token", channelUrlOf: async () => "https://www.youtube.com/channel/UC1",
  getYoutubeAuth: async () => ({ refreshToken: "r" }), noAngle: (text: string) => text.replace(/[<>]/g, ""),
}));
vi.mock("./playlist", () => ({ seriesPlaylist: async () => "PL1", playlistUrl: (id: string) => `https://www.youtube.com/playlist?list=${id}` }));

import { commentOnPublished, ctaComment } from "./comment";

const now = new Date("2026-12-30T12:00:00Z");
const published = { id: 10110, ytId: "VID1", shortId: null, publishAt: new Date("2026-12-30T10:00:00Z"), meta: {}, seriesId: 10007, seriesTitle: "Trinh Thám Nửa Đêm", channel: "trinh-tham" };
const input = { seriesTitle: "Trinh Thám Nửa Đêm", playlistUrl: "https://www.youtube.com/playlist?list=PL1", channelUrl: "https://www.youtube.com/channel/UC1", publishHour: "21h", detective: true };

describe("bình luận kêu gọi của kênh trinh thám", () => {
  const post = vi.fn(async (...request: [string, RequestInit]) => new Response(JSON.stringify({ request: request.length }), { status: 200 }));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", post);
    mocks.rows = [{ ...published }];
  });

  it("câu lấy video chỉ loại kênh bóng đá, không loại kênh trinh thám", async () => {
    await commentOnPublished(now);
    const { params } = new PgDialect().sqlToQuery(mocks.where.mock.calls[0][0] as SQL);
    expect(params).toContain("bong-da");
    expect(params).not.toContain("trinh-tham");
  });

  it("video đã công khai được bình luận một lần bằng câu chữ trinh thám rồi đóng dấu", async () => {
    await commentOnPublished(now);
    expect(post).toHaveBeenCalledTimes(1);
    const { snippet } = JSON.parse(String(post.mock.calls[0][1].body));
    expect(snippet.videoId).toBe("VID1");
    expect(snippet.topLevelComment.snippet.textOriginal).toBe(ctaComment(input));
    expect(mocks.saved).toHaveBeenCalledWith({ meta: { commentedAt: expect.any(String) } });
  });

  it("đã bình luận rồi thì không đăng chồng", async () => {
    mocks.rows = [{ ...published, meta: { commentedAt: "2026-12-30T11:00:00Z" } }];
    await commentOnPublished(now);
    expect(post).not.toHaveBeenCalled();
  });

  it.each([false, true])("mời đoán vụ án, thích, chia sẻ, đăng ký, kèm danh sách phát (short=%s)", (short) => {
    const text = ctaComment({ ...input, short }).toLowerCase();
    for (const phrase of ["vụ án", "thích", "chia sẻ", "đăng ký", "sub_confirmation=1", "list=pl1"]) {
      expect(text).toContain(phrase);
    }
    expect(text).not.toMatch(/chạm lòng|chạm tới bạn|gặp chuyện giống vậy|mỗi đêm|mỗi ngày/);
  });

  it("chưa có danh sách phát thì bỏ dòng đó", () => {
    const text = ctaComment({ ...input, playlistUrl: null });
    expect(text).not.toMatch(/null|undefined/);
    expect(text.split("\n")).toHaveLength(3);
  });
});
