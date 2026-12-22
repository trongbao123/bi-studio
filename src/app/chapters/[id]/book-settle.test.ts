import { describe, expect, it } from "vitest";
import { settleTurn } from "./book-dom";

describe("BOOK-FLICKER AC-1 settleTurn: trang đích phải lên khung thật TRƯỚC khi gỡ lớp phủ lật", () => {
  it("gọi commit (đồng bộ) rồi mới gỡ overlay; không có khoảnh khắc nào khung cũ lộ ra", () => {
    const calls: string[] = [];
    const overlay = { remove: () => calls.push("remove") } as unknown as HTMLElement;

    settleTurn({ overlay, commit: () => calls.push("commit") });

    expect(calls).toEqual(["commit", "remove"]);
  });

  it("commit ném lỗi vẫn gỡ overlay (không kẹt lớp phủ che sách)", () => {
    const calls: string[] = [];
    const overlay = { remove: () => calls.push("remove") } as unknown as HTMLElement;

    expect(() => settleTurn({ overlay, commit: () => { throw new Error("boom"); } })).toThrow("boom");
    expect(calls).toEqual(["remove"]);
  });
});
