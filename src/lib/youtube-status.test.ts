import { describe, expect, it } from "vitest";
import { aiDisclosedStatus, preserveStatusWithAiLabel } from "./youtube-status";

describe("aiDisclosedStatus", () => {
  it("luôn gắn nhãn tổng hợp, không khai dành cho trẻ em, giữ lịch đăng", () => {
    expect(aiDisclosedStatus({ privacyStatus: "private", publishAt: "2026-12-11T12:00:00.000Z" })).toEqual({
      privacyStatus: "private", publishAt: "2026-12-11T12:00:00.000Z", selfDeclaredMadeForKids: false, containsSyntheticMedia: true,
    });
  });
});

describe("preserveStatusWithAiLabel", () => {
  it("video lên lịch: giữ privacyStatus, publishAt, embeddable, publicStatsViewable, license", () => {
    expect(preserveStatusWithAiLabel({ privacyStatus: "private", publishAt: "2026-12-11T12:00:00Z", embeddable: true, publicStatsViewable: true, license: "youtube" })).toEqual({
      privacyStatus: "private", publishAt: "2026-12-11T12:00:00Z", embeddable: true, publicStatsViewable: true, license: "youtube",
      selfDeclaredMadeForKids: false, containsSyntheticMedia: true,
    });
  });
  it("video đã công khai: bỏ publishAt cũ (YouTube từ chối publishAt cho video public)", () => {
    const status = preserveStatusWithAiLabel({ privacyStatus: "public", publishAt: "2026-11-01T00:00:00Z" });
    expect(status.publishAt).toBeUndefined();
    expect(status.privacyStatus).toBe("public");
  });
  it("embeddable=false được giữ nguyên, thiếu thì không tự thêm", () => {
    expect(preserveStatusWithAiLabel({ privacyStatus: "unlisted", embeddable: false }).embeddable).toBe(false);
    expect("embeddable" in preserveStatusWithAiLabel({ privacyStatus: "unlisted" })).toBe(false);
  });
});
