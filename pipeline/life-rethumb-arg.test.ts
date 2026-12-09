import { describe, expect, it } from "vitest";
import { parseLifeThumbsArg } from "./life-rethumb-arg";

describe("parseLifeThumbsArg", () => {
  it("lifethumbs:<id> → id video", () => {
    expect(parseLifeThumbsArg("lifethumbs:10013")).toBe(10013);
  });

  it.each(["lifethumbs:", "lifethumbs:abc", "lifethumbs:0", "lifethumbs:-3", "lifethumbs:1.5", "lifethumbs:1,2", "thumbs:5"])("từ chối %s", (arg) => {
    expect(() => parseLifeThumbsArg(arg)).toThrow(/lifethumbs/);
  });
});
