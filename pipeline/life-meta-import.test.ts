import { expect, it, vi } from "vitest";

vi.mock("@resvg/resvg-js", () => {
  throw new Error("Trình dựng thumbnail chỉ có trên worker ảnh.");
});

it("loads metadata generation on the web server without the native image renderer", async () => {
  const { videoMeta, refreshLifeMetadata } = await import("./prompts");
  expect(refreshLifeMetadata).toBeTypeOf("function");
  expect(videoMeta).toBeTypeOf("function");
});
