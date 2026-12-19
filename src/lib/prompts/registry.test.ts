import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { PROMPT_DB_KEY_PREFIX, PROMPT_NAMESPACES } from "./constants/prompt-pack.constant";
import { PROMPT_KEYS } from "./registry";
import { PromptKind } from "./registry/spec";
import { promptList, promptText } from "./store";

const ROOT = join(__dirname, "../../..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" || name === ".next" ? [] : sourceFiles(path);
    return /\.(ts|tsx|mts)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

/**
 * Có câu truy vấn nào đọc app_settings mà cả chuỗi (tới dấu `;`) không lọc `where`/`orderBy` không.
 * Xét cả chuỗi để truy vấn `from(appSettings).leftJoin(...).where(...)` không bị bắt nhầm.
 */
function hasUnfilteredAppSettingsQuery(source: string): boolean {
  return source.split("from(appSettings)").slice(1)
    .some(rest => !/\.(where|orderBy)\(/.test(rest.split(";")[0]));
}

describe("registry", () => {
  it("mọi khoá nằm trong namespace cho phép, tên chữ thường/số/_", () => {
    for (const key of Object.keys(PROMPT_KEYS)) {
      const [namespace, name] = key.split(".");
      expect(PROMPT_NAMESPACES, key).toContain(namespace);
      expect(name, key).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it("AC-6 fixture (setup toàn bộ test) có đủ mọi khoá registry, cùng biến, cùng loại", () => {
    const pack = buildFixturePack();
    for (const [key, spec] of Object.entries(PROMPT_KEYS)) {
      const entry = pack[key];
      expect(entry, key).toBeDefined();
      if (spec.kind === PromptKind.Text) {
        expect("t" in entry, key).toBe(true);
        const vars = Object.fromEntries(spec.vars.map(name => [name, `<${name}>`]));
        const rendered = promptText(key, vars);
        expect(rendered, key).toContain(`[${key}]`);
        for (const name of spec.vars) expect(rendered, `${key} thiếu biến ${name}`).toContain(`<${name}>`);
      } else {
        expect(promptList(key).length, key).toBeGreaterThan(0);
      }
    }
  });

  it("fixture chỉ chứa marker giả: mọi template bắt đầu bằng [khoá]", () => {
    for (const [key, entry] of Object.entries(buildFixturePack())) {
      if ("t" in entry) expect(entry.t.startsWith(`[${key}]`), key).toBe(true);
      else for (const item of entry.list) expect(item.startsWith(`[${key}`), key).toBe(true);
    }
  });
});

describe("prompt:* không lọt vào truy vấn quét chung / bundle client", () => {
  it("flow/data và studio/telemetry không nhắc tiền tố prompt:", () => {
    for (const file of ["src/lib/flow/data.ts", "src/lib/studio/telemetry.ts"]) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text, file).not.toContain(PROMPT_DB_KEY_PREFIX);
      expect(text, file).not.toContain("lib/prompts");
    }
  });

  it("mọi truy vấn app_settings ngoài src/lib/prompts đều có where (không quét chung toàn bảng)", () => {
    const offenders = [...sourceFiles(join(ROOT, "src")), ...sourceFiles(join(ROOT, "pipeline"))]
      .filter(file => !file.includes("/src/lib/prompts/"))
      .filter(file => hasUnfilteredAppSettingsQuery(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("không file 'use client' nào import src/lib/prompts", () => {
    const offenders = sourceFiles(join(ROOT, "src")).filter(file => {
      const text = readFileSync(file, "utf8");
      return /^\s*["']use client["']/m.test(text) && /from\s+["'](@\/lib\/prompts|[./]+\/prompts)\b/.test(text);
    });
    expect(offenders).toEqual([]);
  });
});
