import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ channel: "trinh-tham", fetch: vi.fn() }));

vi.mock("@/db", () => ({
  db: () => {
    const query = {
      from: () => query,
      innerJoin: () => query,
      where: async () => [{ ch: mocks.channel, value: { refreshToken: "x", channel: "Kênh" } }],
    };

    return { select: () => query };
  },
}));
vi.mock("@/lib/crypto", () => ({ decrypt: (text: string) => text, encrypt: (text: string) => text }));
vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: vi.fn() }));

import { updateYoutubeSnippet } from "@/lib/youtube";

const COPY = { title: "Dải Băng Lốm Đốm", description: "Mô tả", tags: ["truyện trinh thám", "sherlock holmes"] };

const sentTags = () => {
  const update = mocks.fetch.mock.calls.find(([url]) => String(url).includes("/videos?part=snippet"));

  return JSON.parse(update?.[1].body).snippet.tags as string[];
};

beforeEach(() => {
  vi.stubEnv("YOUTUBE_CLIENT_ID", "id");
  vi.stubEnv("YOUTUBE_CLIENT_SECRET", "secret");
  mocks.fetch.mockReset().mockImplementation(async () => Response.json({ access_token: "token" }));
  vi.stubGlobal("fetch", mocks.fetch);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("AC-6 thẻ gửi lên YouTube", () => {
  it("video trinh thám giữ đúng thẻ của mình", async () => {
    mocks.channel = "trinh-tham";

    await updateYoutubeSnippet("yt1", COPY);

    expect(sentTags()).toEqual(COPY.tags);
  });

  it("kênh gốc vẫn có thẻ cố định của kênh", async () => {
    mocks.channel = "main";

    await updateYoutubeSnippet("yt1", COPY);

    expect(sentTags().length).toBeGreaterThan(COPY.tags.length);
  });
});
