import { afterEach, describe, expect, it } from "vitest";
import { buildFixturePack } from "../../../../tests/fixtures/prompt-pack";
import { PromptPackError } from "@/lib/prompts/errors";
import { PROMPT_KEYS } from "@/lib/prompts/registry";
import { text } from "@/lib/prompts/registry/spec";
import { installPromptPack } from "@/lib/prompts/store";
import { shotIdOf, type DirectorShot } from "../edl";
import type { QcIssue } from "../qc-types";
import { filmEditorColdOpenPrompt, filmEditorPatchPrompt, filmEditorWindowPrompt } from "./film-editor";

const SHOTS: DirectorShot[] = [
  { id: shotIdOf(0), start: 0, end: 12, kind: "map" },
  { id: shotIdOf(1), start: 12, end: 30 },
];
const CUES = [{ start: 0, end: 12, text: "Câu một." }, { start: 12, end: 30, text: "Câu hai." }];
const ISSUE: QcIssue = { at: 3, until: 9, criterion: "pacing", severity: "major", note: "ghi chú", suggestion: "gợi ý", shotIds: [shotIdOf(0)] };

afterEach(() => installPromptPack(buildFixturePack()));

describe("filmEditorWindowPrompt", () => {
  it("system và prompt lấy từ khoá kho prompt, biến được chèn đúng chỗ", () => {
    const { system, prompt } = filmEditorWindowPrompt({ channel: "lich-su", lessons: "bài học X", cues: CUES, from: 0, to: 600, windowShots: SHOTS, contextShots: [] });

    expect(system).toBe(`[crew.film_window_system] ${shotIdOf(0)}, ${shotIdOf(1)} 0 600`);
    expect(prompt.startsWith("[crew.film_window_prompt] ")).toBe(true);
    expect(prompt).toContain("[crew.film_mood_lich_su]");
    expect(prompt).toContain("[crew.film_style_transitions]");
    expect(prompt).toContain("bài học X");
    expect(prompt).toContain("[0-12s] Câu một.");
  });

  it("kênh chuyện đời dùng ghi chú mood riêng và kênh này không có mở đầu trailer", () => {
    const { prompt } = filmEditorWindowPrompt({ channel: "chuyen-doi", lessons: "x", cues: CUES, from: 0, to: 600, windowShots: SHOTS, contextShots: [] });

    expect(prompt).toContain("[crew.film_mood_chuyen_doi]");
    expect(prompt).toContain("[crew.film_style_no_cold_open]");
    expect(prompt).not.toContain("[crew.film_style_cold_open]");
  });

  it("kênh lịch sử có mở đầu trailer theo biên của kênh", () => {
    const { prompt } = filmEditorWindowPrompt({ channel: "lich-su", lessons: "x", cues: CUES, from: 0, to: 600, windowShots: SHOTS, contextShots: [] });

    expect(prompt).toContain("[crew.film_style_cold_open] 30 45");
  });

  it("chưa có bài học thì dùng khoá ghi chú rỗng", () => {
    const { prompt } = filmEditorWindowPrompt({ channel: "lich-su", lessons: "  ", cues: CUES, from: 0, to: 600, windowShots: SHOTS, contextShots: [] });

    expect(prompt).toContain("[crew.film_lessons_empty]");
  });

  it("AC-3 template thiếu biến mà code truyền thì ném PromptPackError, không gửi chuỗi thừa", () => {
    const pack = { ...buildFixturePack(), "crew.film_window_system": { t: "không có biến" } };
    installPromptPack(pack, { ...PROMPT_KEYS, "crew.film_window_system": text() });

    expect(() => filmEditorWindowPrompt({ channel: "lich-su", lessons: "x", cues: CUES, from: 0, to: 600, windowShots: SHOTS, contextShots: [] })).toThrow(PromptPackError);
  });
});

describe("filmEditorColdOpenPrompt", () => {
  it("system và prompt theo khoá, tóm tắt shot kèm lời kể", () => {
    const { system, prompt } = filmEditorColdOpenPrompt({ channel: "lich-su", lessons: "bài học X", shots: SHOTS, cues: CUES });

    expect(system).toBe("[crew.film_cold_open_system]");
    expect(prompt.startsWith("[crew.film_cold_open_prompt] ")).toBe(true);
    expect(prompt).toContain(`${shotIdOf(0)} [0-12s] loại=map: Câu một.`);
  });
});

describe("filmEditorPatchPrompt", () => {
  it("system chứa danh sách shot, prompt chứa lỗi QC và shot cần sửa", () => {
    const { system, prompt } = filmEditorPatchPrompt({ channel: "chuyen-doi", lessons: "", issues: [ISSUE], shots: SHOTS, cues: CUES });

    expect(system).toBe(`[crew.film_patch_system] ${shotIdOf(0)}, ${shotIdOf(1)}`);
    expect(prompt).toContain("[crew.film_patch_prompt]");
    expect(prompt).toContain("[3-9s] pacing/major");
    expect(prompt).toContain(`${shotIdOf(0)} [0-12s] loại=map`);
  });
});
