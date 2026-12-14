import { describe, expect, it } from "vitest";
import { PROMPT_DB_KEY_PREFIX } from "@/lib/prompts/constants/prompt-pack.constant";
import { SETTING_KEYS } from "./data";

describe("khoá app_settings của màn flow", () => {
  it("không đọc khoá prompt:* (màn flow trả dữ liệu ra client)", () => {
    const leaked = SETTING_KEYS.filter(key => key.startsWith(PROMPT_DB_KEY_PREFIX));

    expect(leaked).toEqual([]);
    expect(SETTING_KEYS.length).toBeGreaterThan(0);
  });
});
