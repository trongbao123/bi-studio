import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ assets: {} as Record<string, number>, merged: vi.fn() }));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [{ assets: mocks.assets }] }) }),
    update: () => ({
      set: (value: unknown) => {
        mocks.merged(value);
        return { where: async () => undefined };
      },
    }),
  }),
}));

/** Một phản hồi JSON giả của GitHub. */
function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("uploadWebImage (AC-4)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GH_TOKEN", "tok");
    vi.stubEnv("GH_REPO", "owner/repo");
    mocks.assets = {};
    mocks.merged.mockClear();
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("release có sẵn → POST uploads.github.com đúng tên, trả id, ghi videos.assets", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { id: 11 })).mockResolvedValueOnce(reply(201, { id: 99 }));
    const { uploadWebImage } = await import("./release-upload");
    const id = await uploadWebImage({ videoId: 7, name: "long-img-3.jpg", bytes: Buffer.alloc(20_000), contentType: "image/jpeg" });
    expect(id).toBe(99);
    const [uploadUrl, uploadInit] = fetchMock.mock.calls[1];
    expect(String(uploadUrl)).toBe("https://uploads.github.com/repos/owner/repo/releases/11/assets?name=long-img-3.jpg");
    expect((uploadInit as RequestInit).method).toBe("POST");
    expect((uploadInit as { headers: Record<string, string> }).headers["Content-Type"]).toBe("image/jpeg");
    expect(mocks.merged).toHaveBeenCalledTimes(1);
  });

  it("chưa có release → tạo release video-<id> rồi upload", async () => {
    fetchMock.mockResolvedValueOnce(reply(404, {})).mockResolvedValueOnce(reply(201, { id: 12 })).mockResolvedValueOnce(reply(201, { id: 100 }));
    const { uploadWebImage } = await import("./release-upload");
    await uploadWebImage({ videoId: 7, name: "long-img-3.jpg", bytes: Buffer.alloc(20_000), contentType: "image/jpeg" });
    const [createUrl, createInit] = fetchMock.mock.calls[1];
    expect(String(createUrl)).toBe("https://api.github.com/repos/owner/repo/releases");
    expect(JSON.parse(String((createInit as RequestInit).body)).tag_name).toBe("video-7");
    expect(String(fetchMock.mock.calls[2][0])).toContain("/releases/12/assets?name=long-img-3.jpg");
  });

  it("đã có asset cũ cùng tên → upload tên tạm, ghi DB, SAU ĐÓ mới xoá bản cũ và đổi tên bản mới", async () => {
    mocks.assets = { "long-img-3.jpg": 42 };
    fetchMock.mockResolvedValueOnce(reply(200, { id: 11 })).mockResolvedValueOnce(reply(201, { id: 101 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(reply(200, { id: 101 }));
    const { uploadWebImage } = await import("./release-upload");
    const id = await uploadWebImage({ videoId: 7, name: "long-img-3.jpg", bytes: Buffer.alloc(20_000), contentType: "image/jpeg" });
    expect(id).toBe(101);
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/assets\?name=long-img-3\.new-\d+\.jpg$/);
    const [deleteUrl, deleteInit] = fetchMock.mock.calls[2];
    expect(String(deleteUrl)).toBe("https://api.github.com/repos/owner/repo/releases/assets/42");
    expect((deleteInit as RequestInit).method).toBe("DELETE");
    const [renameUrl, renameInit] = fetchMock.mock.calls[3];
    expect(String(renameUrl)).toBe("https://api.github.com/repos/owner/repo/releases/assets/101");
    expect(JSON.parse(String((renameInit as RequestInit).body))).toEqual({ name: "long-img-3.jpg" });
    expect(mocks.merged).toHaveBeenCalledTimes(1);
  });

  it("upload bản mới lỗi khi đã có asset cũ → KHÔNG xoá bản cũ, videos.assets vẫn trỏ asset cũ", async () => {
    mocks.assets = { "long-img-3.jpg": 42 };
    fetchMock.mockResolvedValueOnce(reply(200, { id: 11 })).mockResolvedValueOnce(reply(502, { message: "bad gateway" }));
    const { uploadWebImage } = await import("./release-upload");
    await expect(uploadWebImage({ videoId: 7, name: "long-img-3.jpg", bytes: Buffer.alloc(20_000), contentType: "image/jpeg" })).rejects.toThrow(/502/);
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "DELETE")).toBe(false);
    expect(mocks.merged).not.toHaveBeenCalled();
  });

  it("GitHub từ chối upload → ném lỗi, không ghi videos.assets", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { id: 11 })).mockResolvedValueOnce(reply(422, { message: "bad" }));
    const { uploadWebImage } = await import("./release-upload");
    await expect(uploadWebImage({ videoId: 7, name: "a.jpg", bytes: Buffer.alloc(20_000), contentType: "image/jpeg" })).rejects.toThrow(/422/);
    expect(mocks.merged).not.toHaveBeenCalled();
  });

  it("thiếu GH_TOKEN/GH_REPO → ném lỗi rõ", async () => {
    vi.stubEnv("GH_TOKEN", "");
    const { uploadWebImage } = await import("./release-upload");
    await expect(uploadWebImage({ videoId: 7, name: "a.jpg", bytes: Buffer.alloc(20_000), contentType: "image/jpeg" })).rejects.toThrow(/GH_TOKEN/);
  });
});
