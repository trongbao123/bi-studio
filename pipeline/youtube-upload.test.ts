import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: vi.fn() }));
import { uploadVideo } from "./youtube";

afterEach(() => vi.unstubAllGlobals());

async function initBody(publishAt: Date | null) {
  const file = path.join(await mkdtemp(path.join(tmpdir(), "yt-upload-")), "v.mp4");
  await writeFile(file, "x");
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response("", { status: 200, headers: { location: "https://upload.example/session" } }))
    .mockResolvedValueOnce(Response.json({ id: "abc" }));
  vi.stubGlobal("fetch", fetchMock);
  await uploadVideo("token", { file, title: "t", description: "d", tags: [], publishAt });
  return JSON.parse(fetchMock.mock.calls[0][1].body as string) as { status: Record<string, unknown> };
}

describe("uploadVideo khai báo nội dung AI", () => {
  it("video lên lịch: containsSyntheticMedia=true, riêng tư + publishAt", async () => {
    const { status } = await initBody(new Date("2026-12-11T12:00:00Z"));
    expect(status).toMatchObject({ containsSyntheticMedia: true, selfDeclaredMadeForKids: false, privacyStatus: "private", publishAt: "2026-12-11T12:00:00.000Z" });
  });
  it("đăng ngay (Short/clip): vẫn containsSyntheticMedia=true", async () => {
    const { status } = await initBody(null);
    expect(status).toMatchObject({ containsSyntheticMedia: true, privacyStatus: "public" });
  });
});
