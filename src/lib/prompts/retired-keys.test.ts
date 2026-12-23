import { afterEach, describe, expect, it } from "vitest";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { installPromptPack, invalidPromptKeys, type PromptEntries } from "./store";

const RETIRED: PromptEntries = { "life.rival_opening_rules": { list: ["luật cũ"] }, "life.rival_opening_block": { t: "khối cũ {{openingRule}}" } };

afterEach(() => installPromptPack(buildFixturePack()));

describe("khoá prompt đã nghỉ", () => {
  it("kho thiếu hai khoá mở đầu cũ vẫn nạp được", () => {
    const pack = Object.fromEntries(Object.entries(buildFixturePack()).filter(([key]) => !(key in RETIRED)));

    expect(() => installPromptPack(pack)).not.toThrow();
  });

  it("kho còn hai khoá cũ vẫn nạp và seed được", () => {
    expect(() => installPromptPack({ ...buildFixturePack(), ...RETIRED })).not.toThrow();
    expect(invalidPromptKeys(RETIRED)).toEqual([]);
  });
});
