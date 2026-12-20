import { describe, expect, it } from "vitest";
import { LifeElderTopicGroup } from "./life-elder";
import { heldChapterVersion, renderBlockingIssues } from "./held-chapter";

const source = {
  id: 1, updatedAt: new Date(0),
  content: "Bấm đăng ký kênh. Bà Lan, năm nay 64 tuổi, lặng lẽ nhìn ra sân. Con trai bà bán mảnh đất.",
  elderProfile: { age: 64, gender: "female" as const, topicGroup: LifeElderTopicGroup.IndependentOldAge },
};

describe("owner editorial consent", () => {
  it("AC-5, AC-8 chỉ bỏ qua cho đúng video và phiên bản đã xác nhận", () => {
    const accepted = heldChapterVersion(source, 2);
    expect(renderBlockingIssues(source, 2)).toHaveLength(1);
    expect(renderBlockingIssues(source, 2, accepted)).toEqual([]);
    expect(renderBlockingIssues(source, 3, accepted)).toHaveLength(1);
    expect(renderBlockingIssues({ ...source, content: source.content + " Hết." }, 2, accepted)).toHaveLength(1);
    expect(renderBlockingIssues({ ...source, updatedAt: new Date(1) }, 2, accepted)).toHaveLength(1);
  });

  it("AC-6 không bỏ qua bằng chứng tài sản bị thiếu", () => {
    const missingAsset = { ...source, content: source.content.replace("bán mảnh đất", "ra về") };
    const accepted = heldChapterVersion(missingAsset, 2);
    expect(renderBlockingIssues(missingAsset, 2, accepted)).toHaveLength(1);
  });

  it("VOICE-NORTH AC-7 [YC-5] chương xưng tôi của bà cụ bị giữ lại, kể cả khi chưa có hồ sơ hoặc đã được chủ kênh xác nhận cảnh báo", () => {
    const firstPerson = "Tôi là bà Lan, 64 tuổi. Con trai tôi bán mảnh đất. Chồng tôi đã mất.";
    const withProfile = { ...source, content: firstPerson };
    const noProfile = { ...source, content: firstPerson, elderProfile: null };
    expect(renderBlockingIssues(noProfile, 2)).toHaveLength(1);
    expect(renderBlockingIssues(withProfile, 2, heldChapterVersion(withProfile, 2))).toHaveLength(1);
  });

  it("VOICE-NORTH AC-7 [YC-5] chương ngôi ba về bà cụ (#10100) không bị giữ nhầm khi không có hồ sơ", () => {
    const thirdPerson = { ...source, elderProfile: null, content: "Bà Lài lặng lẽ ngồi bên hiên. “Chồng tôi mất rồi,” bà nói." };
    expect(renderBlockingIssues(thirdPerson, 2)).toEqual([]);
  });
});
