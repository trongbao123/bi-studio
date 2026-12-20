import { beforeEach, describe, expect, it, vi } from "vitest";
import { isWebArtistPrimary } from "./routing";

const mocks = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: () => Promise.resolve(mocks.rows) }) }) }) }));

describe("isWebArtistPrimary: web đứng đầu cài đặt image_routing (chỉ đọc setting, không cần secret)", () => {
  beforeEach(() => {
    mocks.rows = [];
  });

  it("route đầu là web → true", async () => {
    mocks.rows = [{ value: [{ provider: "web", model: "" }, { provider: "grok", model: "" }] }];

    expect(await isWebArtistPrimary()).toBe(true);
  });

  it("route đầu khác web (web ở sau) → false", async () => {
    mocks.rows = [{ value: [{ provider: "grok", model: "" }, { provider: "web", model: "" }] }];

    expect(await isWebArtistPrimary()).toBe(false);
  });

  it("chưa có setting → mặc định không phải web", async () => {
    expect(await isWebArtistPrimary()).toBe(false);
  });
});
