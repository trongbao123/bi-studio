import { describe, expect, it, vi } from "vitest";
import { hasFemaleFirstPersonNarration, lifeElderIssues, lifeElderNarrator, lifeElderProfileSchema, LifeElderTopicGroup, proposeLifeElderProfile } from "./life-elder";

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

  it.each(["Ông nhà tôi mất…", "nó gọi tôi ông già… Bà nhà tôi", "mắng tôi bà con…"])("AC-2 render tolerates incomplete narrator evidence: %s", content => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(lifeElderNarrator({ elderProfile: PROFILE, title: "", outline: "", content })).toEqual(PROFILE);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("AC-2 bằng chứng từ thân xác nhận hồ sơ lưu", () => {
    expect(lifeElderIssues({ profile: PROFILE, content: BODY })).toEqual([]);
    expect(lifeElderNarrator({ elderProfile: PROFILE, title: "Tiêu đề", outline: "Dàn ý", content: BODY })).toEqual(PROFILE);
  });

  it("AC-2 không lấy tuổi của mẹ hoặc tuổi trên metadata để xác nhận người kể trẻ", () => {
    const content = "Tôi là bà Mai, 41 tuổi. Mẹ tôi 68 tuổi. Con trai tôi đòi lấy sổ đỏ căn nhà của tôi.";
    expect(lifeElderIssues({ profile: PROFILE, content }).length).toBeGreaterThan(0);
    expect(lifeElderNarrator({ elderProfile: PROFILE, title: "68 tuổi", outline: "Người kể 68 tuổi", content })).toEqual(PROFILE);
  });

  it("AC-2 không nhận tuổi nhân vật được trích thoại làm tuổi người kể", () => {
    const content = 'Tôi đứng ngoài cửa. Mẹ nói: “Tôi là bà Mai, 68 tuổi.” Con trai bà đòi lấy sổ đỏ căn nhà.';
    expect(lifeElderIssues({ profile: PROFILE, content }).length).toBeGreaterThan(0);
  });

  it.each([
    "Tôi nhìn ông hàng xóm 68 tuổi. Chồng tôi đứng bên cạnh.",
    "Tôi có con trai 68 tuổi. Chồng tôi mất đã lâu.",
    "Tôi chăm mẹ 68 tuổi. Chồng tôi giúp tôi.",
    "Tôi nghe bà Mai 68 tuổi kể chuyện. Chồng tôi cũng nghe.",
  ])("AC-2 không mượn tuổi người được người kể nhắc tới: %s", introduction => {
    const content = `${introduction} Con dâu tôi đòi sổ đỏ căn nhà.`;
    expect(lifeElderIssues({ profile: PROFILE, content }).length).toBeGreaterThan(0);
  });

  it("AC-2 nhận tự giới thiệu đúng ngữ pháp và giới tính từ bạn đời trong thân", () => {
    const content = "Tôi tên là Mai, năm nay 68 tuổi. Chồng tôi đã mất. Con dâu tôi đòi sổ đỏ căn nhà.";
    expect(lifeElderIssues({ profile: PROFILE, content })).toEqual([]);
  });

  it.each([
    ["bà", "female"],
    ["ông", "male"],
  ] as const)("AC-2 nhận giới tính tự xưng sau tên là: %s", (role, gender) => {
    const content = `Tôi tên là ${role} Mai, 68 tuổi. Con dâu tôi đòi sổ đỏ căn nhà.`;
    expect(lifeElderIssues({ profile: { ...PROFILE, gender }, content })).toEqual([]);
  });

  it.each([
    ["Ông nhà tôi mất sớm. Con trai gọi tôi ra nói chuyện.", "female"],
    ["Bà nhà tôi mất sớm. Nó gọi tôi ông già.", "male"],
  ] as const)("AC-2 xác định người kể từ cách gọi bạn đời ở nhà: %s", (relation, gender) => {
    const content = `Tôi năm nay 68 tuổi. ${relation} Con dâu tôi đòi sổ đỏ căn nhà.`;
    expect(lifeElderIssues({ profile: { ...PROFILE, gender }, content })).toEqual([]);
  });

  it("AC-2 giới tính tự xưng và quan hệ bạn đời trái nhau vẫn bị chặn", () => {
    const content = "Tôi tên là bà Mai, 68 tuổi. Vợ tôi đứng cạnh tôi. Con dâu tôi đòi sổ đỏ căn nhà.";
    expect(lifeElderIssues({ profile: PROFILE, content }).length).toBeGreaterThan(0);
  });

  it.each([
    "Tôi 25 tuổi khi sinh con đầu lòng.",
    "Tôi 25 tuổi lúc đó.",
    "Lúc đó. Tôi 25 tuổi.",
  ])("AC-2 tuổi hồi tưởng có mốc rõ không phủ nhận tuổi người kể hiện tại: %s", historicalAge => {
    expect(lifeElderIssues({ profile: PROFILE, content: `${BODY} ${historicalAge}` })).toEqual([]);
  });

  it.each(["Tôi năm nay 69 tuổi.", "Tôi hiện nay 69 tuổi khi con trai về thăm."])("AC-2 hai tuổi hiện tại trái nhau vẫn bị chặn: %s", presentAge => {
    const content = `${BODY} ${presentAge}`;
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

  it("AC-11 hồ sơ null hoặc thiếu của truyện cũ không bật luật mới", () => {
    const source = { title: "Truyện cũ", outline: "Cũ", content: "Tôi 41 tuổi." };
    expect(lifeElderNarrator({ ...source, elderProfile: null })).toBeUndefined();
    expect(lifeElderNarrator(source)).toBeUndefined();
  });

  it("AC-11 JSON sai kiểu không được coi là hồ sơ legacy-null", () => {
    const malformed = false as unknown as typeof PROFILE;
    expect(lifeElderNarrator({ elderProfile: malformed, title: "Nguồn", outline: "Nguồn", content: BODY })).toBeUndefined();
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

  it.each([
    ["Mẹ bị con bỏ mặc sau khi chồng qua đời", LifeElderTopicGroup.BurdenReversal],
    ["Ông bố cô độc không ai chăm", LifeElderTopicGroup.BurdenReversal],
    ["Bà mẹ chăm chồng, con coi bà là gánh nặng", LifeElderTopicGroup.BurdenReversal],
    ["Con trai chiếm căn nhà sau khi cha mất", LifeElderTopicGroup.InheritanceConflict],
    ["Mẹ bị con ép sang tên sổ đỏ", LifeElderTopicGroup.InheritanceConflict],
    ["Chồng bỏ vợ sau 40 năm hôn nhân", LifeElderTopicGroup.LateLifeLove],
  ])("AC-1 phân biệt lõi truyện tổng hợp ngoài tên nhóm: %s", (title, topicGroup) => {
    expect(proposeLifeElderProfile({ title, outline: "", number: 3 }).topicGroup).toBe(topicGroup);
  });

  it("AC-1 giữ giới tính người kể có căn cứ trong nguồn, không ép mặc định nữ", () => {
    const profile = proposeLifeElderProfile({ title: "Vợ Tôi Rời Đi", outline: "Người kể: tôi — người cha bị con bỏ mặc.", number: 3 });
    expect(profile.gender).toBe("male");
  });
});

it("AC-4 uses the configured series voice when a legacy narrator has no gender cues", async () => {
  const { lifeVoice, LIFE_TTS_VOICE_FEMALE } = await import("./life");
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(lifeVoice("Tôi đi bộ về nhà.", "", LIFE_TTS_VOICE_FEMALE)).toBe(LIFE_TTS_VOICE_FEMALE);
    expect(warning).toHaveBeenCalled();
  } finally {
    warning.mockRestore();
  }
});

describe("LIFE-RIVAL-STYLE AC-1 người dẫn kể ngôi thứ ba", () => {
  const THIRD_BODY = "Bà Lân, năm nay 68 tuổi, ngồi lặng trước tờ giấy chia nhà. Con trai bà đòi sổ đỏ. Trong ngăn tủ bà còn giữ 200 triệu đồng dưỡng già.";

  it("nhận tuổi và giới tính nhân vật chính từ cách người dẫn kể", () => {
    expect(lifeElderIssues({ profile: PROFILE, content: THIRD_BODY })).toEqual([]);
  });

  it("ông được nhận là nam", () => {
    const male = { ...PROFILE, gender: "male" as const };
    const content = THIRD_BODY.replace("Bà Lân", "Ông Lân").replace("Con trai bà", "Con trai ông");
    expect(lifeElderIssues({ profile: male, content })).toEqual([]);
  });

  it("tuổi trong thoại không thay cho tuổi nhân vật", () => {
    const content = "“Bà Lân 40 tuổi rồi mà.” Người hàng xóm nói vậy. Con trai bà đòi sổ đỏ, bà giữ 200 triệu.";
    expect(lifeElderIssues({ profile: PROFILE, content })).toContain("Tuổi người kể trong thân không khớp hồ sơ 60–75 tuổi.");
  });

  it.each([
    ["hàng xóm nêu tuổi sau nhân vật chính", `${THIRD_BODY} Hàng xóm là bà Mai, 72 tuổi, ở đầu ngõ.`],
    ["tuổi quá khứ của chính nhân vật", `${THIRD_BODY} Năm bà Lân 20 tuổi, bà lấy chồng.`],
    ["độc thoại không ngoặc sau lời giới thiệu", `${THIRD_BODY} Tôi phải giữ lấy căn nhà này, bà tự nhủ.`],
  ])("AC-1 giữ tuổi nhân vật chính: %s", (_name, content) => {
    expect(lifeElderIssues({ profile: PROFILE, content })).toEqual([]);
  });

  it("AC-1 mốc 'năm nay' đứng sau từ chỉ thời gian vẫn là tuổi hiện tại", () => {
    const content = "Mỗi ngày, bà Lân, năm nay 68 tuổi, ra chợ từ sớm. Con trai bà đòi sổ đỏ, bà giữ 200 triệu đồng dưỡng già.";
    expect(lifeElderIssues({ profile: PROFILE, content })).toEqual([]);
  });

  it("AC-1 nhận người dẫn nêu tuổi bằng đại từ", () => {
    const content = "Bà ngồi lặng trước tờ giấy chia nhà. Năm nay bà đã 68 tuổi. Con trai bà đòi sổ đỏ, bà giữ 200 triệu đồng dưỡng già.";
    expect(lifeElderIssues({ profile: PROFILE, content })).toEqual([]);
  });

  it.each([
    ["Năm ấy bà Lân 20 tuổi, bà lấy chồng."],
    ["Hồi đó, bà Lân 30 tuổi, bà đi buôn xa."],
  ])("AC-1 mốc tuổi quá khứ đặt trước lời giới thiệu hiện tại không thay tuổi nhân vật: %s", past => {
    expect(lifeElderIssues({ profile: PROFILE, content: `${past} ${THIRD_BODY}` })).toEqual([]);
  });

  it("AC-1 thân ngôi tôi có người khác nêu tuổi trước lời tự giới thiệu vẫn nhận tuổi người kể", () => {
    const content = "Sáng sớm, bà Mai, 72 tuổi, sang chơi. Tôi tên là Mai Lan, năm nay 68 tuổi. Con trai tôi đòi sổ đỏ, tôi giữ 200 triệu đồng. Chồng tôi đã mất.";
    expect(lifeElderIssues({ profile: PROFILE, content })).toEqual([]);
  });

  it("ngôi tôi cũ vẫn hợp lệ", () => {
    expect(lifeElderIssues({ profile: PROFILE, content: BODY })).toEqual([]);
  });
});

describe("VOICE-NORTH AC-7 [YC-5] cảnh báo chương ngôi thứ nhất của nhân vật nữ (không chặn render)", () => {
  const THIRD_PERSON_FEMALE = "Bà Lài lặng lẽ ngồi bên hiên. Năm nay bà 68 tuổi. “Tôi không đi đâu hết,” bà nói. “Chồng tôi mất rồi,” bà nói thêm. Con trai bà đòi sổ đỏ.";

  it.each([
    ["tự giới thiệu là bà, nêu tuổi", BODY],
    ["chồng tôi mất sớm, tôi năm nay 68 (ngoài ngoặc)", "Chồng tôi mất sớm, tôi năm nay 68 tuổi. Con trai tôi đòi sổ đỏ."],
    ["vợ/chồng nêu rõ người kể là nữ", "Chồng tôi mất khi thằng út lên bốn. Tôi ở vậy nuôi con."],
  ])("cảnh báo: %s", (_name, content) => {
    expect(hasFemaleFirstPersonNarration({ content })).toBe(true);
  });

  it.each([
    ["ngôi ba, 'Tôi'/'Chồng tôi' trong “…” (#10100)", THIRD_PERSON_FEMALE],
    ["ngôi ba, thoại gạch đầu dòng", "Bà Lài lặng lẽ.\n— Chồng tôi mất rồi. Tôi không đi đâu hết.\nCon trai bà im lặng."],
    ["ngôi ba, thoại «…» (ch10130)", "Bà Lài lặng lẽ ngồi bên hiên. «Tôi muốn xin làm lại giấy tờ,» bà nói. «Chồng tôi mất rồi.»"],
    ["ngôi ba, thoại «…» nhiều dòng", "Bà Lài lặng lẽ.\n«Chồng tôi mất rồi.\nTôi không đi đâu hết.»\nCon trai bà im lặng."],
    ["ngôi ba, thoại ‘…’", "Bà Lài lặng lẽ. ‘Chồng tôi mất rồi,’ bà nói."],
    ["ngôi ba, thoại \"…\"", "Bà Lài lặng lẽ. \"Chồng tôi mất rồi,\" bà nói."],
    ["ngôi ba, bà viết thư không ngoặc (ch10128)", "Bà Lài lặng lẽ ngồi bên hiên.\nBà viết: Ngày 14. Con trai đến đòi sổ đỏ. Tôi không ký.\nBà gấp tờ giấy lại."],
    ["ngôi ba, bà ghi/nghĩ không ngoặc", "Bà Lài ghi: Chồng tôi mất rồi.\nBà nghĩ: Tôi phải giữ nhà."],
    ["người đàn ông kể 'hai vợ chồng tôi' (v8)", "Hai vợ chồng tôi dựng nhà từ năm 1990. Tôi là ông Bình, 68 tuổi."],
    ["người đàn ông kể, 'ông nhà tôi' là ông nội (v8)", "Giỗ ông nhà tôi xưa nay chỉ có một mâm cơm. Bố tôi mất từ năm tôi mười sáu tuổi. Tôi dắt xe ra sau, mẹ tôi quay đi."],
    ["ngôi tôi của nhân vật nam", "Tôi là ông Bình, 68 tuổi. Vợ tôi mất sớm. Con trai tôi đòi sổ đỏ."],
    ["ngôi tôi chưa rõ giới, chỉ có hồ sơ nữ", "Tôi ngồi bên hiên. Con trai tôi đòi sổ đỏ."],
  ])("không cảnh báo: %s", (_name, content) => {
    expect(hasFemaleFirstPersonNarration({ content })).toBe(false);
  });
});
