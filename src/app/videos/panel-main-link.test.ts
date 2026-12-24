import { describe, expect, it } from "vitest";
import { hubCard } from "./__tests__/hub-fixture";
import { panelMainLink } from "./panel-main-link";

const BASE = { video: hubCard({ id: 7, status: "held" }), chapterId: 3, isEditable: false, isScriptHeld: false, hasActionMain: false };

describe("nút chính của khung chi tiết", () => {
  it("AC-7: có nút hành động chính thì không thêm liên kết chính thứ hai", () => {
    expect(panelMainLink({ ...BASE, hasActionMain: true })).toBeNull();
  });

  it("AC-7: kịch bản bị giữ dẫn tới chương", () => {
    expect(panelMainLink({ ...BASE, isScriptHeld: true, isEditable: true })?.href).toBe("/chapters/3#edit-held");
    expect(panelMainLink({ ...BASE, isScriptHeld: true })?.href).toBe("/chapters/3");
  });

  it("AC-6: video và Short đã đăng mở YouTube Studio", () => {
    expect(panelMainLink({ ...BASE, video: hubCard({ status: "published", youtubeShortId: "s1" }) })?.href).toContain("/video/s1/edit");
  });

  it("AC-7: trạng thái không có việc gì để bấm vẫn dẫn tới tiến trình", () => {
    expect(panelMainLink(BASE)?.href).toBe("/videos/7");
  });
});
