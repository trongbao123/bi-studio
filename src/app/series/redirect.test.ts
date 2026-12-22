import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

describe("AC-1 /series gộp vào /stories", () => {
  it("chuyển /series về /stories, không đụng /series/[id]", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const rule = redirects.find((item) => item.source === "/series");

    expect(rule?.destination).toBe("/stories");
    expect(redirects.some((item) => item.source.startsWith("/series/"))).toBe(false);
  });
});
