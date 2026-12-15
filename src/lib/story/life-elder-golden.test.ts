import { expect, it } from "vitest";
import { lifeElderIssues, LifeElderTopicGroup } from "./life-elder";

it("AC-2 synthetic golden distinguishes valid narrator evidence from unrelated age and ambiguous terms", () => {
  const profile = { age: 68, gender: "female" as const, topicGroup: LifeElderTopicGroup.InheritanceConflict };
  const valid = "Tôi là bà Mai, 68 tuổi. Con dâu tôi đòi sổ đỏ căn nhà. Tôi giữ 200 triệu đồng.";
  const sources = { valid, wrongNarrator: valid.replace("68 tuổi", "41 tuổi. Mẹ tôi 68 tuổi"), ambiguousFamilyAndAsset: "Tôi là bà Mai, 68 tuổi. Tôi đi trên con đường cũ, nghĩ về tiền lệ." };
  const golden = Object.fromEntries(Object.entries(sources).map(([name, content]) => [name, lifeElderIssues({ profile, content })]));
  expect(golden).toMatchInlineSnapshot(`
    {
      "ambiguousFamilyAndAsset": [
        "Thân truyện thiếu quan hệ con cái/con dâu/con rể cụ thể.",
        "Thân truyện thiếu tài sản hoặc khoản tiền cụ thể.",
      ],
      "valid": [],
      "wrongNarrator": [
        "Tuổi người kể trong thân không khớp hồ sơ 60–75 tuổi.",
      ],
    }
  `);
});
