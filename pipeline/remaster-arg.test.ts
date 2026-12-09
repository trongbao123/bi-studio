import { describe, expect, it } from "vitest";
import { parseRemasterArg } from "./remaster-arg";

describe("parseRemasterArg", () => {
  it("remaster:<id> → id video", () => {
    expect(parseRemasterArg("remaster:10013")).toBe(10013);
  });

  it.each(["remaster:", "remaster:abc", "remaster:0", "remaster:-3", "remaster:1.5", "remaster:1,2"])("từ chối %s", (arg) => {
    expect(() => parseRemasterArg(arg)).toThrow(/remaster/);
  });
});
