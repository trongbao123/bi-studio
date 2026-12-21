import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Các mô-đun kéo cơ sở dữ liệu hoặc kho prompt, không được nạp vào form chạy trên trình duyệt. */
const SERVER_ONLY_IMPORT = /from "@\/lib\/story\/(life|history)"|from "@\/db|from "@\/lib\/prompts/;

describe("form tạo truyện chạy trên trình duyệt", () => {
  it.each(["wizard-state.ts", "new-series-wizard.tsx"])("%s không import mô-đun phía máy chủ", (file) => {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), "utf-8");

    expect(source).not.toMatch(SERVER_ONLY_IMPORT);
  });
});
