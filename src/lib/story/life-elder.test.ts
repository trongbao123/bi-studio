import { describe, expect, it } from "vitest";
import { lifeElderIssues, lifeElderNarrator, lifeElderProfileSchema, LifeElderTopicGroup, proposeLifeElderProfile } from "./life-elder";

/** Hồ sơ và lời kể tổng hợp, không lấy từ truyện hoặc prompt riêng. */
const PROFILE = { age: 68, gender: "female" as const, topicGroup: LifeElderTopicGroup.InheritanceConflict };
/** Thân nguồn xác nhận người kể, con cái và tài sản cụ thể. */
const BODY = "Tôi là bà Mai, 68 tuổi. Con trai tôi đòi lấy sổ đỏ căn nhà của tôi. Tôi giữ lại 200 triệu đồng dưỡng già và quyết định tự sống.";

describe("LIFE-ELDER-AUDIENCE hồ sơ người kể", () => {
  it.each([60, 75])("AC-2 nhận tuổi biên %s và giữ nhóm đề tài", age => {
    expect(lifeElderProfileSchema.parse({ ...PROFILE, age })).toEqual({ ...PROFILE, age });
  });

  it.each([59, 76, 68.5])("AC-2 loại tuổi ngoài contract %s", age => {
    expect(lifeElderProfileSchema.safeParse({ ...PROFILE, age }).success).toBe(false);
  });

  it("AC-1 chỉ nhận bốn nhóm đề tài và hai giới tính", () => {
    expect(Object.values(LifeElderTopicGroup)).toHaveLength(4);
    expect(lifeElderProfileSchema.safeParse({ ...PROFILE, gender: "unknown" }).success).toBe(false);
    expect(lifeElderProfileSchema.safeParse({ ...PROFILE, topicGroup: "old-group" }).success).toBe(false);
  });

  it("AC-2 bằng chứng từ thân xác nhận hồ sơ lưu", () => {
    expect(lifeElderIssues({ profile: PROFILE, content: BODY })).toEqual([]);
    expect(lifeElderNarrator({ elderProfile: PROFILE, title: "Tiêu đề", outline: "Dàn ý", content: BODY })).toEqual(PROFILE);
  });

  it("AC-2 không lấy tuổi của mẹ hoặc tuổi trên metadata để xác nhận người kể trẻ", () => {
    const content = "Tôi là bà Mai, 41 tuổi. Mẹ tôi 68 tuổi. Con trai tôi đòi lấy sổ đỏ căn nhà của tôi.";
    expect(lifeElderIssues({ profile: PROFILE, content }).length).toBeGreaterThan(0);
    expect(() => lifeElderNarrator({ elderProfile: PROFILE, title: "68 tuổi", outline: "Người kể 68 tuổi", content })).toThrow();
  });

  it("AC-2 không nhận tuổi nhân vật được trích thoại làm tuổi người kể", () => {
    const content = 'Tôi đứng ngoài cửa. Mẹ nói: “Tôi là bà Mai, 68 tuổi.” Con trai bà đòi lấy sổ đỏ căn nhà.';
    expect(lifeElderIssues({ profile: PROFILE, content }).length).toBeGreaterThan(0);
  });

  it("AC-2 phát hiện tuổi và giới tính trái hồ sơ gốc", () => {
    expect(lifeElderIssues({ profile: { ...PROFILE, age: 69 }, content: BODY }).length).toBeGreaterThan(0);
    expect(lifeElderIssues({ profile: { ...PROFILE, gender: "male" }, content: BODY }).length).toBeGreaterThan(0);
  });

  it("AC-2 tài sản và con cái cần cụm có nghĩa, không khớp con đường hoặc tiền lệ", () => {
    const content = "Tôi là bà Mai, 68 tuổi. Tôi đi trên con đường cũ, nghĩ về một tiền lệ.";
    expect(lifeElderIssues({ profile: PROFILE, content }).length).toBeGreaterThanOrEqual(2);
  });

  it("AC-6 hồ sơ null hoặc thiếu của truyện cũ không bật luật mới", () => {
    const source = { title: "Truyện cũ", outline: "Cũ", content: "Tôi 41 tuổi." };
    expect(lifeElderNarrator({ ...source, elderProfile: null })).toBeUndefined();
    expect(lifeElderNarrator(source)).toBeUndefined();
  });
});

describe("LIFE-ELDER-AUDIENCE đề tài dry-run", () => {
  it.each([
    ["Con dâu đòi sổ đỏ", LifeElderTopicGroup.InheritanceConflict],
    ["Giữ tiền phòng thân, không ở với con", LifeElderTopicGroup.IndependentOldAge],
    ["Con coi tôi là gánh nặng, tôi tự đứng dậy", LifeElderTopicGroup.BurdenReversal],
    ["Tình già tuổi xế chiều", LifeElderTopicGroup.LateLifeLove],
  ])("AC-1 phân nhóm xác định từ lõi đề tài: %s", (title, topicGroup) => {
    const source = { title, outline: "", number: 7 };
    expect(proposeLifeElderProfile(source).topicGroup).toBe(topicGroup);
    expect(proposeLifeElderProfile(source)).toEqual(proposeLifeElderProfile(source));
  });

  it("AC-1 đề tài ngoài ngách nhận hồ sơ hợp lệ thay vì giữ người kể 41 tuổi", () => {
    const profile = proposeLifeElderProfile({ title: "Bỏ vợ nghèo", outline: "Tôi là ông Bình, 41 tuổi.", number: 8 });
    expect(lifeElderProfileSchema.safeParse(profile).success).toBe(true);
    expect(profile.age).not.toBe(41);
  });
});
