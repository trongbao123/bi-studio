import { describe, expect, it } from "vitest";
import { METADATA_HOLD_REASON } from "@/lib/story/metadata-hold";
import { metadataHold } from "./life-meta-hold";

describe("META-GATE-HOLD metadataHold", () => {
  it("AC-2 metadata còn lỗi → quyết định held và lý do ghi rõ lỗi", () => {
    const hold = metadataHold({ decision: "publish", issues: ["Tags thiếu"] });
    expect(hold.decision).toBe("held");
    expect(hold.problems).toHaveLength(1);
    expect(hold.problems[0]).toContain(METADATA_HOLD_REASON);
    expect(hold.problems[0]).toContain("Tags thiếu");
  });

  it("AC-2 giữ lại cả khi QC video cho phép đăng, không cho tự đăng", () => {
    expect(metadataHold({ decision: "approval", issues: ["x"] }).decision).toBe("held");
  });

  it("AC-3 metadata đạt → giữ nguyên quyết định QC, không thêm lý do", () => {
    expect(metadataHold({ decision: "publish", issues: [] })).toEqual({ decision: "publish", problems: [] });
    expect(metadataHold({ decision: "reject", issues: undefined }).decision).toBe("reject");
  });
});
