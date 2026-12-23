import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { reconcileUpload } from "./reconcile";

const mocks = vi.hoisted(() => ({
  uploadError: "" as string | null, auth: null as { refreshToken: string; channelId: string | null } | null,
  items: [] as unknown[], channel: vi.fn(), set: vi.fn(), where: vi.fn(), fetch: vi.fn(),
  holders: [] as unknown[], lookup: vi.fn(), owner: {} as Record<string, unknown>, notify: vi.fn(),
}));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: mocks.notify }));
function selection(columns: Record<string, unknown>) {
  if ("seriesId" in columns) {
    const joined = { innerJoin: () => joined, where: async () => [mocks.owner] };

    return joined;
  }

  return { where: (condition: unknown) => selected({ columns, condition }) };
}

vi.mock("@/db", () => ({
  db: () => ({
    select: (columns: Record<string, unknown>) => ({ from: () => selection(columns) }),
    update: () => ({ set: (patch: unknown) => ({ where: (condition: unknown) => {
      mocks.set(patch);
      mocks.where(condition);

      return { returning: async () => [{ id: 12 }] };
    } }) }),
  }),
}));
async function selected({ columns, condition }: { columns: Record<string, unknown>; condition: unknown }) {
  if ("uploadError" in columns) return [{ uploadError: mocks.uploadError }];
  mocks.lookup(condition);

  return mocks.holders;
}

vi.mock("@/lib/youtube", () => ({ accessToken: async () => "bearer", channelOfVideo: mocks.channel, getYoutubeAuth: async () => mocks.auth }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: async () => undefined }));

const scheduled = { id: "abcDEF12345", snippet: { channelId: "UC-mine", publishedAt: "2026-12-20T01:00:00Z" }, status: { publishAt: "2027-01-01T12:00:00Z" } };
const marked = "CẦN ĐỐI SOÁT YOUTUBE: youtu.be/abcDEF12345 (ECONNRESET)";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.uploadError = marked;
  mocks.auth = { refreshToken: "r", channelId: "UC-mine" };
  mocks.items = [scheduled];
  mocks.holders = [];
  mocks.owner = { seriesId: 3, genre: "Chuyện đời", channel: "chuyen-doi", meta: {} };
  mocks.channel.mockResolvedValue("chuyen-doi");
  mocks.fetch.mockImplementation(async () => Response.json({ items: mocks.items }));
  vi.stubGlobal("fetch", mocks.fetch);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("reconcile:<videoId>:<youtubeId|none>", () => {
  it("id đúng kênh: ghi id, url, giờ hẹn, published/scheduled và xoá dấu", async () => {
    await reconcileUpload("reconcile:12:abcDEF12345");
    expect(mocks.fetch.mock.calls[0][0]).toBe("https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=abcDEF12345");
    expect(mocks.set).toHaveBeenCalledWith({
      youtubeVideoId: "abcDEF12345", youtubeUrl: "https://youtu.be/abcDEF12345", publishAt: new Date("2027-01-01T12:00:00Z"),
      status: "published", uploadStatus: "scheduled", uploadError: null, updatedAt: expect.any(Date),
    });
    const condition = new PgDialect().sqlToQuery(mocks.where.mock.calls[0][0] as SQL);
    expect(condition.sql).toContain(`coalesce("videos"."upload_error", '') like`);
    expect(condition.params).toEqual([12, "CẦN ĐỐI SOÁT YOUTUBE:%", marked]);
  });

  it("id đã gắn cho hàng khác (video dài hoặc Short): từ chối, không ghi", async () => {
    mocks.holders = [{ id: 9 }];
    await expect(reconcileUpload("reconcile:12:abcDEF12345")).rejects.toThrow("video #9");
    const lookup = new PgDialect().sqlToQuery(mocks.lookup.mock.calls[0][0] as SQL);
    expect(lookup.sql).toContain(`"videos"."youtube_video_id" =`);
    expect(lookup.sql).toContain(`"videos"."youtube_short_id" =`);
    expect(lookup.sql).toContain(`"videos"."meta"->'companionShort'->>'youtubeId' =`);
    expect(lookup.sql).toContain(`"videos"."meta"->'companionShort'->'clips' @>`);
    expect(lookup.params).toEqual([12, "abcDEF12345", "abcDEF12345", "abcDEF12345", '[{"youtubeId":"abcDEF12345"}]']);
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("kênh có Short: tin báo liệt kê playlist, thumbnail, Short", async () => {
    await reconcileUpload("reconcile:12:abcDEF12345");
    const [text] = mocks.notify.mock.calls[0];
    expect(text).toContain("playlist:3");
    expect(text).toContain("thumbnail");
    expect(text).toContain("Short");
  });

  it("bóng đá: không nhắc Short", async () => {
    mocks.owner = { seriesId: 4, genre: "Bóng đá", channel: "bong-da", meta: {} };
    await reconcileUpload("reconcile:12:abcDEF12345");
    const [text] = mocks.notify.mock.calls[0];
    expect(text).toContain("playlist:4");
    expect(text).not.toContain("Short");
  });

  it("video công khai ngay: lấy giờ đăng từ publishedAt", async () => {
    mocks.items = [{ ...scheduled, status: {} }];
    await reconcileUpload("reconcile:12:abcDEF12345");
    expect(mocks.set.mock.calls[0][0]).toMatchObject({ publishAt: new Date("2026-12-20T01:00:00Z") });
  });

  it("none: về failed, không hỏi YouTube", async () => {
    await reconcileUpload("reconcile:12:none");
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.set).toHaveBeenCalledWith({ uploadStatus: "failed", uploadError: expect.not.stringContaining("CẦN ĐỐI SOÁT"), updatedAt: expect.any(Date) });
  });

  it.each([null, "lỗi thường"])("hàng không có dấu (%s): từ chối", async (uploadError) => {
    mocks.uploadError = uploadError;
    await expect(reconcileUpload("reconcile:12:none")).rejects.toThrow("không chờ đối soát");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("video của kênh khác, không tồn tại hoặc kênh chưa kết nối: từ chối, không ghi", async () => {
    mocks.items = [{ ...scheduled, snippet: { ...scheduled.snippet, channelId: "UC-other" } }];
    await expect(reconcileUpload("reconcile:12:abcDEF12345")).rejects.toThrow("không thuộc kênh");
    mocks.items = [];
    await expect(reconcileUpload("reconcile:12:abcDEF12345")).rejects.toThrow("không tìm thấy");
    mocks.auth = { refreshToken: "r", channelId: null };
    await expect(reconcileUpload("reconcile:12:abcDEF12345")).rejects.toThrow("kết nối");
    mocks.auth = null;
    await expect(reconcileUpload("reconcile:12:abcDEF12345")).rejects.toThrow("kết nối");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it.each(["none", "abcDEF12345"])("lượt upload còn đang chạy: từ chối gỡ dấu (%s)", async (target) => {
    mocks.uploadError = `CẦN ĐỐI SOÁT YOUTUBE: đang tải lên, nhịp ${new Date(Date.now() - 60_000).toISOString()}`;
    await expect(reconcileUpload(`reconcile:12:${target}`)).rejects.toThrow("còn đang tải");
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("nhịp đã tắt quá hạn (tiến trình chết): đối soát được", async () => {
    mocks.uploadError = `CẦN ĐỐI SOÁT YOUTUBE: đang tải lên, nhịp ${new Date(Date.now() - 11 * 60_000).toISOString()}`;
    await reconcileUpload("reconcile:12:none");
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ uploadStatus: "failed" }));
  });

  it.each(["reconcile:x:none", "reconcile:12", "reconcile:12:", "reconcile:12:a b", "reconcile:0:none"])("tham số sai %s", async (argument) => {
    await expect(reconcileUpload(argument)).rejects.toThrow("Lệnh đối soát sai");
    expect(mocks.set).not.toHaveBeenCalled();
  });
});
