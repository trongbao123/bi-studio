import { describe, expect, it } from "vitest";
import { chapterStep } from "./chapter-step";

const chapter = (status: string) => ({ id: 5, status });
const video = (status: string, uploadStatus = "none") => ({ id: 9, status, uploadStatus }) as never;

describe("chapterStep", () => {
  it("video lỗi dựng hoặc lỗi đăng → chip đỏ, dẫn tới video", () => {
    expect(chapterStep(chapter("approved"), video("failed"))).toMatchObject({ label: "Video lỗi", tone: "bad", href: "/videos/9" });
    expect(chapterStep(chapter("approved"), video("ready", "failed"))).toMatchObject({ label: "Video lỗi", tone: "bad" });
  });
  it("đã đăng → xanh; đang dựng → chạy; chờ duyệt video → vàng, dẫn tới hàng duyệt", () => {
    expect(chapterStep(chapter("approved"), video("published"))).toMatchObject({ label: "Đã đăng", tone: "ok" });
    expect(chapterStep(chapter("approved"), video("rendering"))).toMatchObject({ label: "Đang dựng", tone: "run" });
    expect(chapterStep(chapter("approved"), video("held"))).toMatchObject({ label: "Chờ duyệt video", tone: "warn", href: "/videos?loc=review" });
  });
  it("chưa có video: bản nháp chờ duyệt chương, đã duyệt chờ dựng, còn lại là dàn ý không có nút", () => {
    expect(chapterStep(chapter("draft"), undefined)).toMatchObject({ label: "Chờ duyệt chương", tone: "warn", href: "/chapters/5" });
    expect(chapterStep(chapter("approved"), undefined)).toMatchObject({ label: "Đã duyệt", tone: "idle", href: "/chapters/5" });
    expect(chapterStep(chapter("outline"), undefined)).toEqual({ label: "Dàn ý", tone: "idle", href: null, cta: null });
  });
});
