import { describe, expect, it } from "vitest";
import { classifyRun, type CliRunFailure } from "./cli-output";
import { QuotaExhaustedError } from "./gemini";

const base: CliRunFailure = { code: 1, signal: null, elapsedMs: 5_000, timedOut: false, stdout: "", stderr: "", prompt: "PROMPT BÍ MẬT RẤT DÀI CỦA TÁC GIẢ" };

describe("DOCTOR-PER-ACT C: lỗi CLI rõ nguyên nhân", () => {
  it("log rỗng vẫn nêu exit code và thời gian chạy, không còn 'lỗi không rõ'", () => {
    const error = classifyRun("claude", base);
    expect(error.message).toContain("exit 1");
    expect(error.message).toContain("5s");
    expect(error.message).not.toContain("lỗi không rõ");
  });

  it("quá hạn thì nói quá thời gian kèm số giây và signal", () => {
    const error = classifyRun("claude", { ...base, code: null, signal: "SIGKILL", elapsedMs: 1_200_000, timedOut: true });
    expect(error.message).toContain("quá thời gian");
    expect(error.message).toContain("1200s");
    expect(error.message).toContain("SIGKILL");
  });

  it("bị signal ngoài hạn ghi rõ signal", () => {
    const error = classifyRun("codex", { ...base, code: null, signal: "SIGTERM" });
    expect(error.message).toContain("SIGTERM");
    expect(error.message).not.toContain("quá thời gian");
  });

  it("đầu ra vượt giới hạn được phân biệt", () => {
    const error = classifyRun("claude", { ...base, stderr: "Error: Claude's response exceeded the 32000 output token maximum" });
    expect(error.message).toContain("vượt giới hạn đầu ra");
  });

  it("hết lượt vẫn là QuotaExhaustedError", () => {
    expect(classifyRun("claude", { ...base, stderr: "You've hit your session limit" })).toBeInstanceOf(QuotaExhaustedError);
  });

  it("giữ tối đa 2 dòng đầu stderr, bỏ dòng lặp prompt và che secret", () => {
    const stderr = ["PROMPT BÍ MẬT RẤT DÀI CỦA TÁC GIẢ", "token=sk-ant-oat01-abcdefghijklmnopqrstuvwxyz lỗi mạng", "dòng hai hợp lệ", "dòng ba bị cắt"].join("\n");
    const error = classifyRun("claude", { ...base, stderr });
    expect(error.message).not.toContain("PROMPT BÍ MẬT");
    expect(error.message).not.toContain("sk-ant-oat01-abcdefghijklmnopqrstuvwxyz");
    expect(error.message).toContain("dòng hai hợp lệ");
    expect(error.message).not.toContain("dòng ba");
  });
});
