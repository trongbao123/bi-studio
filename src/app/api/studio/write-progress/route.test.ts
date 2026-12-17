import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authorized: vi.fn(), one: vi.fn(), active: vi.fn() }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorized }));
vi.mock("@/lib/story/write-progress-query", () => ({ loadWriteProgress: mocks.one, loadActiveWriteProgress: mocks.active }));

import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorized.mockResolvedValue(true);
  mocks.active.mockResolvedValue([{ chapterId: 1 }]);
  mocks.one.mockResolvedValue({ chapterId: 5 });
});

it("401 khi chưa đăng nhập Studio", async () => {
  mocks.authorized.mockResolvedValue(false);
  const response = await GET(new Request("http://x/api/studio/write-progress"));
  expect(response.status).toBe(401);
  expect(mocks.active).not.toHaveBeenCalled();
});

it("không có chapterId thì trả danh sách đang viết", async () => {
  const response = await GET(new Request("http://x/api/studio/write-progress"));
  expect(await response.json()).toEqual({ items: [{ chapterId: 1 }] });
});

it("có chapterId thì trả một chương, chưa ghi thì rỗng", async () => {
  expect(await (await GET(new Request("http://x/api/studio/write-progress?chapterId=5"))).json()).toEqual({ items: [{ chapterId: 5 }] });
  mocks.one.mockResolvedValue(null);
  expect(await (await GET(new Request("http://x/api/studio/write-progress?chapterId=5"))).json()).toEqual({ items: [] });
});

it("chapterId sai trả 400", async () => {
  for (const bad of ["abc", "0", "-1", "1.5"]) {
    expect((await GET(new Request(`http://x/api/studio/write-progress?chapterId=${bad}`))).status).toBe(400);
  }
});
