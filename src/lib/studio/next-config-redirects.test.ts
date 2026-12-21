import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { LEGACY_EDITOR_REDIRECTS } from "./constants/editor-href.constant";

describe("next.config redirects", () => {
  it("AC-2 /videos/<số>/edit chuyển vĩnh viễn (308) sang /videos/<số>", async () => {
    const redirects = await nextConfig.redirects?.();

    const legacy = redirects?.filter(({ source }) => source.startsWith("/videos/"));

    expect(legacy).toEqual([...LEGACY_EDITOR_REDIRECTS]);
    expect(legacy?.every(({ permanent }) => permanent)).toBe(true);
  });

  it("AC-3 luật chỉ khớp id số và không đổi query (seg, cue, scene, asset, v, shot đi qua nguyên vẹn)", async () => {
    const [rule] = (await nextConfig.redirects?.()) ?? [];

    expect(rule.source).toBe("/videos/:id(\\d+)/edit");
    expect(rule.destination).toBe("/videos/:id");
    expect(rule.destination).not.toContain("?");
  });

  it("/series chuyển tạm (307) sang /stories, không đụng /series/<id>", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const series = redirects.find(({ source }) => source === "/series");

    expect(series).toMatchObject({ destination: "/stories", permanent: false });
    expect(redirects.some(({ source }) => source.startsWith("/series/"))).toBe(false);
  });
});
