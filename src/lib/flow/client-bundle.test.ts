import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Module nằm trong bundle client (flow-studio → model → tts-used) không được kéo kho prompt/DB qua `story/life`. */
const CLIENT_SAFE_FILE = path.resolve(__dirname, "tts-used.ts");

/** Đường nhập kéo theo kho prompt, DB (postgres) vào bundle client. */
const SERVER_ONLY_IMPORT = /from\s+"@\/lib\/story\/life"/;

describe("RCA F1 — bundle client không import module có kho prompt/DB", () => {
  it("tts-used.ts lấy hằng giọng từ file constant, không từ story/life", () => {
    const source = readFileSync(CLIENT_SAFE_FILE, "utf8");

    expect(source).not.toMatch(SERVER_ONLY_IMPORT);
  });
});
