import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** File production quét tĩnh (log Actions của repo public không được chứa prompt). */
const SOURCE_GLOBS = ["src/**/*.ts", "src/**/*.tsx", "pipeline/**/*.ts", "scripts/**/*.ts", "scripts/**/*.mts"];

/** Dòng ghi log. */
const LOG_LINE = /\b(?:console\.(?:log|info|warn|error|debug)|logger\.\w+|notify)\(/;

/** Giá trị prompt chèn vào log: kết quả builder prompt hoặc biến system/prompt/messages. */
const PROMPT_IN_LOG = /\b(?:promptText|promptList|systemStyle|artStyle|writerSystem)\(|\$\{\s*(?:system|prompt|systemPrompt|userPrompt|messages)\s*[}.\[]/;

describe("log không chứa prompt", () => {
  it("không dòng console/log/notify nào của code production chèn nội dung prompt", () => {
    const files = SOURCE_GLOBS.flatMap(pattern => globSync(pattern)).filter(file => !/\.test\.|\.d\.ts/.test(file));
    const offenders = files.flatMap(file =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, index) => ({ file, line, number: index + 1 }))
        .filter(({ line }) => LOG_LINE.test(line) && PROMPT_IN_LOG.test(line))
        .map(({ file: name, number }) => `${name}:${number}`),
    );

    expect(offenders).toEqual([]);
  });
});
