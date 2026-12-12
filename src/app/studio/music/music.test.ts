import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicTrack } from "@/lib/music-library";
import { decideMusicTrackAction } from "./actions";
import MusicLibraryPage from "./page";

const mocks = vi.hoisted(() => ({
  authorized: vi.fn(),
  decideMusicTrack: vi.fn(),
  readMusicLibrary: vi.fn(),
  readMusicGeneration: vi.fn(),
  revalidatePath: vi.fn(),
  connection: vi.fn(async () => {}),
}));

vi.mock("@/components/workspace-back-link", () => ({ WorkspaceBackLink: ({ fallbackHref, children }: { fallbackHref: string; children: ReactNode }) => createElement("a", { href: fallbackHref }, children) }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorized }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath, updateTag: vi.fn() }));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/lib/music-library", async (load) => ({
  ...(await load<typeof import("@/lib/music-library")>()),
  decideMusicTrack: mocks.decideMusicTrack,
  readMusicLibrary: mocks.readMusicLibrary,
  readMusicGeneration: mocks.readMusicGeneration,
}));

const EMPTY_SENTENCE = "Chưa có bài nào chờ duyệt — nhạc được sinh tự động mỗi ngày";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function track(overrides: Partial<MusicTrack>): MusicTrack {
  return {
    id: "t1",
    channel: "chuyen-doi",
    mood: "calm",
    prompt: "p",
    asset: "a1.mp3",
    url: "https://github.com/o/r/releases/download/music-library/a1.mp3",
    durationSec: 40,
    lufs: -18,
    status: "pending",
    createdAt: "2026-12-07T00:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorized.mockResolvedValue(true);
  mocks.decideMusicTrack.mockResolvedValue(true);
  mocks.readMusicLibrary.mockResolvedValue([]);
  mocks.readMusicGeneration.mockResolvedValue(null);
});

describe("decideMusicTrackAction (AC-4; case 13, 14)", () => {
  it("case 13: chưa đăng nhập Studio → từ chối, không ghi, không làm mới trang", async () => {
    mocks.authorized.mockResolvedValue(false);
    const state = await decideMusicTrackAction({}, form({ channel: "chuyen-doi", id: "t1", status: "approved" }));
    expect(state.error).toBeTruthy();
    expect(state.ok).toBeUndefined();
    expect(mocks.decideMusicTrack).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(["deleted", "pending", "", "APPROVED"])("case 14: status %j → lỗi, không ghi", async (status) => {
    const state = await decideMusicTrackAction({}, form({ channel: "chuyen-doi", id: "t1", status }));
    expect(state.error).toBeTruthy();
    expect(mocks.decideMusicTrack).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("thiếu id hoặc kênh → lỗi, không ghi", async () => {
    expect((await decideMusicTrackAction({}, form({ channel: "chuyen-doi", status: "approved" }))).error).toBeTruthy();
    expect((await decideMusicTrackAction({}, form({ id: "t1", status: "approved" }))).error).toBeTruthy();
    expect(mocks.decideMusicTrack).not.toHaveBeenCalled();
  });

  it.each(["approved", "rejected"] as const)("AC-4: %s → lưu ngay theo kênh/id/status và làm mới /studio/music", async (status) => {
    const state = await decideMusicTrackAction({}, form({ channel: "lich-su", id: "t9", status }));
    expect(state.error).toBeUndefined();
    expect(state.ok).toBeTruthy();
    expect(mocks.decideMusicTrack).toHaveBeenCalledWith({ channel: "lich-su", id: "t9", status });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/studio/music");
  });

  it("id lạ (thư viện trả false) → báo lỗi, không làm mới trang", async () => {
    mocks.decideMusicTrack.mockResolvedValue(false);
    const state = await decideMusicTrackAction({}, form({ channel: "chuyen-doi", id: "khong-co", status: "approved" }));
    expect(state.error).toBeTruthy();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("lỗi ghi DB → trả error trong state, không ném", async () => {
    mocks.decideMusicTrack.mockRejectedValue(new Error("DB sập"));
    await expect(decideMusicTrackAction({}, form({ channel: "chuyen-doi", id: "t1", status: "approved" }))).resolves.toHaveProperty("error");
  });
});

describe("trang /studio/music (AC-4)", () => {
  // RCA MUSIC-AI-1: cacheComponents prerender mọi route lúc build — đọc DB trước connection() làm `next build` chết khi thiếu DATABASE_URL.
  it("chờ request (connection) TRƯỚC khi đọc thư viện nhạc từ DB", async () => {
    mocks.readMusicLibrary.mockResolvedValue([]);
  mocks.readMusicGeneration.mockResolvedValue(null);
    mocks.connection.mockClear();
    mocks.readMusicLibrary.mockClear();
    await MusicLibraryPage();
    expect(mocks.connection).toHaveBeenCalled();
    expect(mocks.connection.mock.invocationCallOrder[0]).toBeLessThan(mocks.readMusicLibrary.mock.invocationCallOrder[0]);
  });

  it("chưa có bài nào → hiện đúng câu trạng thái rỗng", async () => {
    const html = renderToStaticMarkup(await MusicLibraryPage());
    expect(html).toContain(EMPTY_SENTENCE);
    expect(html).not.toContain("<audio");
  });

  it("đọc thư viện của cả hai kênh", async () => {
    renderToStaticMarkup(await MusicLibraryPage());
    expect(mocks.readMusicLibrary).toHaveBeenCalledWith("chuyen-doi");
    expect(mocks.readMusicLibrary).toHaveBeenCalledWith("lich-su");
  });

  it("bài chờ duyệt: có trình nghe preload=none, nút Duyệt và Bỏ qua, và không còn câu trạng thái rỗng", async () => {
    mocks.readMusicLibrary.mockImplementation(async (channel: string) =>
      channel === "chuyen-doi" ? [track({ id: "t1", url: "https://github.com/o/r/releases/download/music-library/cho-duyet.mp3" })] : [],
    );
    const html = renderToStaticMarkup(await MusicLibraryPage());
    expect(html).toContain("<audio");
    expect(html).toContain('preload="none"');
    expect(html).toContain("controls");
    expect(html).toContain("https://github.com/o/r/releases/download/music-library/cho-duyet.mp3");
    expect(html).toContain("Duyệt");
    expect(html).toContain("Bỏ qua");
    expect(html).not.toContain(EMPTY_SENTENCE);
  });

  it("hiện số bài đã duyệt trên 3 của mood", async () => {
    mocks.readMusicLibrary.mockImplementation(async (channel: string) =>
      channel === "chuyen-doi"
        ? [track({ id: "a", status: "approved" }), track({ id: "b", status: "approved" }), track({ id: "c", status: "pending" })]
        : [],
    );
    const html = renderToStaticMarkup(await MusicLibraryPage());
    expect(html).toContain("2/3");
  });

  it("bài đã duyệt có trình nghe và nút Bỏ duyệt gửi status=rejected", async () => {
    mocks.readMusicLibrary.mockImplementation(async (channel: string) =>
      channel === "chuyen-doi" ? [track({ id: "ok1", status: "approved" })] : [],
    );
    const html = renderToStaticMarkup(await MusicLibraryPage());
    expect(html).toContain("Bỏ duyệt");
    expect(html).toContain('name="id" value="ok1"');
    expect(html).toMatch(/<button(?=[^>]*value="rejected")(?=[^>]*name="status")[^>]*>Bỏ duyệt/);
    expect(html).toContain("<audio");
  });

  it("trình nghe có aria-label theo kênh, mood và thứ tự", async () => {
    mocks.readMusicLibrary.mockImplementation(async (channel: string) =>
      channel === "chuyen-doi" ? [track({ id: "p1" }), track({ id: "p2" })] : [],
    );
    const html = renderToStaticMarkup(await MusicLibraryPage());
    expect(html).toMatch(/<audio[^>]*aria-label="[^"]*Êm dịu[^"]*1"/);
    expect(html).toMatch(/<audio[^>]*aria-label="[^"]*Êm dịu[^"]*2"/);
  });

  it("URL không phải github.com thì không render <audio>, hiện chữ báo", async () => {
    mocks.readMusicLibrary.mockImplementation(async (channel: string) =>
      channel === "chuyen-doi" ? [track({ id: "x", url: "https://evil.test/a.mp3" })] : [],
    );
    const html = renderToStaticMarkup(await MusicLibraryPage());
    expect(html).not.toContain("<audio");
    expect(html).not.toContain("evil.test");
    expect(html).toContain("Không nghe thử được");
  });

  it("MINOR 3: bài có url null (ghi tay hỏng) không làm trang ném, hiện chữ báo thay trình nghe", async () => {
    mocks.readMusicLibrary.mockImplementation(async (channel: string) =>
      channel === "chuyen-doi" ? [{ ...track({ id: "n" }), url: null as unknown as string }] : [],
    );
    const html = renderToStaticMarkup(await MusicLibraryPage());
    expect(html).not.toContain("<audio");
    expect(html).toContain("Không nghe thử được");
  });
});


it("shows actual CPU track provenance and library fallback outcome", async () => {
  mocks.readMusicLibrary.mockResolvedValue([track({ engine: "cpu", asset: "ai-music-cpu-calm.mp3" })]);
  mocks.readMusicGeneration.mockResolvedValue({ engines: ["cpu"], libraryFallback: true, createdAt: "2026-12-11" });
  const html = renderToStaticMarkup(await MusicLibraryPage());
  expect(html).toContain("cpu");
  expect(html).toContain("library");
});
