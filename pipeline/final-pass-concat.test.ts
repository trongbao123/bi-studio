import { describe, expect, it } from "vitest";
import { concatPartsArgs } from "./render";

describe("concatPartsArgs (nối đoạn pass cuối, copy)", () => {
  const args = concatPartsArgs({ partsList: "p.txt", audio: "a.m4a", seconds: 20, out: "o.mp4" });

  it("không dùng -shortest ở chế độ copy (rụng khung cuối tuỳ thứ tự gói tin)", () => {
    expect(args).toContain("-c");
    expect(args).not.toContain("-shortest");
  });

  it("giới hạn độ dài bằng -t theo tổng thời lượng đã biết, ghi ra file đích", () => {
    const at = args.indexOf("-t");
    expect(args[at + 1]).toBe("20");
    expect(at).toBeGreaterThan(args.lastIndexOf("-i"));
    expect(args.at(-1)).toBe("o.mp4");
  });
});
