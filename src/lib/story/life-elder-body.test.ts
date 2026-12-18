import { describe, expect, it } from "vitest";
import { LifeElderIssue } from "./enums/LifeElderIssue.enum";
import { lifeElderIssueCodes, lifeElderIssues, LifeElderTopicGroup } from "./life-elder";
import { assembleLifeTeaser, bodyEventIssues } from "./life-teaser";

/** A fictional source with its own narrator evidence. */
const profile = { age: 67, gender: "female" as const, topicGroup: LifeElderTopicGroup.InheritanceConflict };
const introduction = "Tôi là bà Lan, 67 tuổi. Con trai tôi 39 tuổi. Mảnh đất rộng 200 mét vuông.";
const scene = "— Mẹ ký bán nhà đi!\n— Con bỏ tay ra!\n— Mẹ định giữ nhà cho ai?\n— Cho mẹ.\nTôi là bà Lan, 67 tuổi. Tôi gỡ tay con trai khỏi tờ đơn.";
const invitation = "Cô bác nhớ đăng ký kênh để nghe tiếp nhé.";

describe("AC-2 nguồn lời kể sau câu chào", () => {
  it("chặn mở kiểu hồ sơ và lời mời theo dõi ở đầu thân (ngoài khoảng 50–70% độ dài)", () => {
    const content = [invitation, introduction].join(" ");
    expect(bodyEventIssues(content)).not.toEqual([]);
    expect(lifeElderIssueCodes({ profile, content })).toContain(LifeElderIssue.ChannelCta);
    expect(lifeElderIssues({ profile, content })).toContain("Thân truyện có lời kêu gọi tương tác kênh ngoài khoảng giữa truyện (50–70% độ dài); lời mời đúng chỗ ở giữa truyện được giữ.");
  });

  it("cho qua đối đầu có thoại và lời mời ở câu chào", () => {
    const content = assembleLifeTeaser("Một tờ đơn đặt trước mặt mẹ.", invitation, scene);
    expect(bodyEventIssues(scene)).toEqual([]);
    expect(lifeElderIssues({ profile, content })).toEqual([]);
  });
});

it("AC-9 nhận tuổi hiện tại sau cụm giải thích vai trò của bà Lài", () => {
  const content = "Bà Lài, người mẹ chồng năm nay 64 tuổi đang gói bánh cho con dâu bán lấy tiền.";
  const codes = lifeElderIssueCodes({ profile: { ...profile, age: 64 }, content });
  expect(codes).not.toContain(LifeElderIssue.NarratorAge);
});

it.each(["Bà Lài, con dâu năm nay 64 tuổi.", "Bà Lài, người mẹ chồng năm nay 65 tuổi."])("AC-10 không lấy tuổi sai từ %s", content => {
  expect(lifeElderIssueCodes({ profile: { ...profile, age: 64 }, content })).toContain(LifeElderIssue.NarratorAge);
});
