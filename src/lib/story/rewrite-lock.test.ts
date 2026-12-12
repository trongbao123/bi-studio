import { describe, expect, it } from "vitest";
import { REWRITE_STALL_MS, rewriteLockReleaseVerdict } from "./rewrite-lock";

const held = { content: "Truyện đã viết", gateUnresolved: true, writerBusy: false, idleMs: 0 };

describe("rewriteLockReleaseVerdict — chỉ bỏ khoá khi chương không ở giữa lượt viết", () => {
  it("chương trống → không bỏ khoá (render sẽ dựng truyện rỗng)", () => {
    expect(rewriteLockReleaseVerdict({ ...held, content: "  \n" })).toMatchObject({ allowed: false });
  });

  it("có lượt writer/critic đang chạy → không bỏ khoá", () => {
    expect(rewriteLockReleaseVerdict({ ...held, writerBusy: true })).toMatchObject({ allowed: false });
  });

  it("viết xong nhưng kẹt cổng kịch bản → bỏ khoá được ngay", () => {
    expect(rewriteLockReleaseVerdict(held)).toEqual({ allowed: true });
  });

  it("chưa có cổng, vừa ghi nội dung gần đây (đang viết dở) → không bỏ khoá", () => {
    expect(rewriteLockReleaseVerdict({ ...held, gateUnresolved: false, idleMs: REWRITE_STALL_MS - 1 })).toMatchObject({ allowed: false });
  });

  it("chưa có cổng và đã im quá ngưỡng (runner chết giữa chừng) → bỏ khoá được", () => {
    expect(rewriteLockReleaseVerdict({ ...held, gateUnresolved: false, idleMs: REWRITE_STALL_MS })).toEqual({ allowed: true });
  });
});
