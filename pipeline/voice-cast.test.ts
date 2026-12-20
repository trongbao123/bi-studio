import { describe, expect, it } from "vitest";
import { cachedVoiceScript, castVoices, faithful, groupTurns, ivoiSegments, NARRATOR, stripTags, TURN_GAP, type Turn } from "./voice-cast";
import { IVOI_VOICE_FEMALE, IVOI_VOICES } from "./tts-ivoi";

const turns: Turn[] = [
  { speaker: NARRATOR, style: "slow", text: "Tôi năm nay năm mươi lăm tuổi. <sigh>" },
  { speaker: "Khoa", style: "cold", text: "Mẹ sang ở tạm nhà con Linh đi." },
  { speaker: NARRATOR, style: "", text: "Tôi đứng yên." },
  { speaker: "Linh", style: "awkward", text: "Nhà con có hai phòng." },
  { speaker: "ông Bảy", style: "warm", text: "Tôi biết thế nào bà cũng về." },
];
const script = {
  narrator: { gender: "female" as const, age: 55 },
  characters: [
    { name: "Khoa", gender: "male" as const, age: 33 },
    { name: "Linh", gender: "female" as const, age: 30 },
    { name: "ông Bảy", gender: "male" as const, age: 75 },
  ],
  turns,
};

describe("phân vai", () => {
  it("mẹ 55 tuổi giọng nữ trung niên, mỗi nhân vật một giọng khác nhau", () => {
    const cast = castVoices(script);
    expect(cast[NARRATOR]).toBe("Gacrux");
    expect(cast["ông Bảy"]).toBe("Algenib");
    expect(cast.Khoa).toBe("Charon");
    expect(new Set(Object.values(cast)).size).toBe(4);
  });
  it("nhóm gọi TTS tối đa 2 giọng", () => {
    const cast = castVoices(script);
    const groups = groupTurns(turns, cast);
    for (const g of groups) expect(new Set(g.map((t) => cast[t.speaker])).size).toBeLessThanOrEqual(2);
    expect(groups.flat()).toEqual(turns);
  });
  it("cắt nhóm theo độ dài", () => {
    const cast = { [NARRATOR]: "Gacrux" };
    const long = Array.from({ length: 5 }, () => ({ speaker: NARRATOR, style: "", text: "a".repeat(1000) }));
    expect(groupTurns(long, cast, 3000).map((g) => g.length)).toEqual([3, 2]);
  });
});

describe("giữ đúng chữ truyện", () => {
  const original = "Tôi năm nay năm mươi lăm tuổi.\n\n– Mẹ sang ở tạm nhà con Linh đi – Khoa nói.";
  it("chỉ thêm thẻ / đổi dấu → nhận", () => {
    expect(faithful(original, [
      { speaker: NARRATOR, style: "", text: "Tôi năm nay năm mươi lăm tuổi. <sigh>" },
      { speaker: "Khoa", style: "", text: "Mẹ sang ở tạm nhà con Linh đi" },
      { speaker: NARRATOR, style: "", text: "Khoa nói." },
    ])).toBe(true);
  });
  it("bỏ đoạn → không nhận", () => {
    expect(faithful(original, [{ speaker: NARRATOR, style: "", text: "Tôi năm nay năm mươi lăm tuổi." }])).toBe(false);
  });
  it("bỏ thẻ khi làm phụ đề", () => {
    expect(stripTags("Tôi đứng yên. <long pause> Rồi tôi đi.")).toBe("Tôi đứng yên. Rồi tôi đi.");
  });
});

describe("phân vai chuyện đời: người kể già đúng giới tính", () => {
  it("bà mẹ kể → Gacrux, con trai → giọng nam, không trùng người kể", () => {
    const cast = castVoices({
      narrator: { gender: "female", age: 60 },
      characters: [{ name: "Tuấn", gender: "male", age: 32 }, { name: "Lan", gender: "female", age: 30 }],
      turns: [{ speaker: "Tuấn", style: "", text: "Mẹ về quê đi." }, { speaker: "Lan", style: "", text: "Nhà chật lắm." }],
    });
    expect(cast.narrator).toBe("Gacrux");
    expect(["Charon", "Iapetus", "Orus", "Algenib", "Schedar", "Achird", "Puck", "Umbriel"]).toContain(cast.Tuấn);
    expect(["Sulafat", "Vindemiatrix", "Achernar", "Leda", "Aoede", "Despina"]).toContain(cast.Lan);
  });
});

describe("ivoi phân vai", () => {
  const turns = [
    { speaker: NARRATOR, style: "", text: "Tôi đứng yên. <sigh>" },
    { speaker: NARRATOR, style: "", text: "Cái muôi còn trong tay." },
    { speaker: "Khoa", style: "", text: "Mẹ đi đi." },
    { speaker: "Vy", style: "", text: "Con chào mẹ." },
    { speaker: "Linh", style: "", text: "Mẹ ở đây với con." },
    { speaker: NARRATOR, style: "", text: "Tôi gật đầu." },
  ];
  const script = {
    narrator: { gender: "female" as const, age: 60 },
    characters: [
      { name: "Khoa", gender: "male" as const, age: 33 },
      { name: "Vy", gender: "female" as const, age: 30 },
      { name: "Linh", gender: "female" as const, age: 28 },
    ],
    turns,
  };
  it("nhân vật nữ không trùng giọng người kể dù ivoi chỉ 2 giọng nữ", () => {
    const cast = castVoices(script, IVOI_VOICES);
    expect(cast[NARRATOR]).toBe(IVOI_VOICE_FEMALE);
    expect(cast.Vy).not.toBe(IVOI_VOICE_FEMALE);
    expect(cast.Linh).not.toBe(IVOI_VOICE_FEMALE);
    expect(cast.Khoa).toBe("vi_hoangnam_story_ipa");
  });
  it("bỏ thẻ khỏi chữ đọc, KHÔNG gộp qua ranh giới lượt lời (review vòng 1: mỗi lượt vẫn một mốc phụ đề), đổi giọng mới ngừng một nhịp", () => {
    const cast = castVoices(script, IVOI_VOICES);
    const seg = ivoiSegments(turns, cast, 4000);
    expect(seg.map((s) => s.voice)).toEqual([IVOI_VOICE_FEMALE, IVOI_VOICE_FEMALE, "vi_hoangnam_story_ipa", "vi_female_quynh_anh", "vi_female_quynh_anh", IVOI_VOICE_FEMALE]);
    expect(seg.map((s) => s.text)).toEqual(["Tôi đứng yên.", "Cái muôi còn trong tay.", "Mẹ đi đi.", "Con chào mẹ.", "Mẹ ở đây với con.", "Tôi gật đầu."]);
    // Lặng chỉ khi đổi giọng: lượt 0→1 (cùng người kể) và 3→4 (Vy/Linh cùng giọng ivoi) không lặng; 1→2, 2→3, 4→5 lặng TURN_GAP.
    expect(seg.map((s) => s.pauseAfter)).toEqual([0, TURN_GAP, TURN_GAP, 0, TURN_GAP, 0]);
  });

  it("KHÔNG gộp qua ranh giới lượt lời dù cùng giọng và còn dư trần ký tự (hồi quy major review vòng 1)", () => {
    const seg = ivoiSegments(
      [{ speaker: NARRATOR, style: "", text: "Tôi đứng yên." }, { speaker: NARRATOR, style: "", text: "Cái muôi còn trong tay." }],
      { [NARRATOR]: "x" },
      4000,
    );
    expect(seg.map((s) => s.text)).toEqual(["Tôi đứng yên.", "Cái muôi còn trong tay."]);
  });

  it("lượt chỉ còn dấu câu sau khi bỏ thẻ bị bỏ qua — không thành job rỗng, không tính lặng cho lượt bị bỏ (hồi quy #88)", () => {
    const seg = ivoiSegments(
      [
        { speaker: NARRATOR, style: "", text: "Tôi nhìn con." },
        { speaker: "Lan", style: "", text: "<sob> …" },
        { speaker: NARRATOR, style: "", text: "Nó không nói gì." },
      ],
      { [NARRATOR]: "x", Lan: "y" },
      4000,
    );
    expect(seg.map((s) => s.voice)).toEqual(["x", "x"]);
    expect(seg.map((s) => s.text)).toEqual(["Tôi nhìn con.", "Nó không nói gì."]);
    expect(seg.map((s) => s.pauseAfter)).toEqual([0, 0]);
  });

  it("lượt dài hơn trần cắt thêm ở ranh giới câu (không cắt giữa câu), vẫn cùng giọng không lặng giữa đoạn", () => {
    const text = Array.from({ length: 20 }, (_, i) => `Câu số ${i} dài vừa phải để vượt trần sáu trăm ký tự.`).join(" ");
    const seg = ivoiSegments([{ speaker: NARRATOR, style: "", text }], { [NARRATOR]: "x" }, 4000);
    expect(seg.length).toBeGreaterThan(1);
    for (const s of seg) {
      expect(s.text.length).toBeLessThanOrEqual(600);
      expect(s.voice).toBe("x");
      expect(s.pauseAfter).toBe(0);
      expect(s.text.trim()).toMatch(/[.!?…]$/);
    }
    expect(seg.map((s) => s.text).join(" ")).toBe(text);
  });

  it("số kiểu Việt giữ nguyên, không bị tách giữa chữ số (hồi quy review vòng 2)", () => {
    // Lượt ngắn hơn trần: gửi nguyên văn, không qua tách/nối câu.
    const short = ivoiSegments(
      [{ speaker: NARRATOR, style: "", text: "Ông vay 3.500.000 đồng. Lúc 9.30 sáng ông về." }],
      { [NARRATOR]: "x" },
      4000,
    );
    expect(short.map((s) => s.text)).toEqual(["Ông vay 3.500.000 đồng. Lúc 9.30 sáng ông về."]);

    // Lượt dài hơn trần: tách ở ranh giới câu qua sentences(), số vẫn không bị tách.
    const filler = "Rồi tôi ngồi lặng im nhìn ra cửa chờ tin. ".repeat(15);
    const long = ivoiSegments(
      [{ speaker: NARRATOR, style: "", text: `${filler}Ông vay 3.500.000 đồng lúc 9.30 sáng.` }],
      { [NARRATOR]: "x" },
      4000,
    );
    expect(long.length).toBeGreaterThan(1);
    expect(long.some((s) => s.text.includes("3. 500"))).toBe(false);
    expect(long.at(-1)!.text).toContain("3.500.000 đồng lúc 9.30 sáng.");
  });
});

describe("ivoi — không nhấn nhá theo cảm xúc/thẻ nữa (LIFE-VOICE-CLEAN AC-1/AC-2)", () => {
  it("cùng giọng, cảm xúc khác nhau: giữ 2 lượt riêng (không gộp), không cắt theo cảm xúc, không lặng theo thẻ giữa câu", () => {
    const seg = ivoiSegments(
      [
        { speaker: NARRATOR, style: "calm", text: "Tôi về nhà." },
        { speaker: NARRATOR, style: "holding back tears", text: "Con không ra mở cửa. <long pause> Tôi đứng đó." },
      ],
      { [NARRATOR]: "x" },
      4000,
    );
    expect(seg).toEqual([
      { voice: "x", text: "Tôi về nhà.", pauseAfter: 0 },
      { voice: "x", text: "Con không ra mở cửa. Tôi đứng đó.", pauseAfter: 0 },
    ]);
  });
});

it("bỏ file phân vai ghi dở hoặc sai cấu trúc, kể cả khi lời đọc còn khớp", () => {
  expect(cachedVoiceScript("{", "Xin chào.")).toBeNull();
  expect(cachedVoiceScript(JSON.stringify({ turns: [{ speaker: "An", style: "", text: "Xin chào." }] }), "Xin chào.")).toBeNull();
});

it("VOICE-NORTH AC-5 [YC-1] khoảng lặng khi đổi người nói đúng 0,3 giây và chỉ áp ở chỗ đổi người", () => {
  const cast = { [NARRATOR]: "Đức Trí", Lan: "Ngọc Linh" };
  const pauses = ivoiSegments([
    { speaker: NARRATOR, style: "", text: "Bà Lài nhìn ra sân." },
    { speaker: NARRATOR, style: "", text: "Gió thổi qua hiên." },
    { speaker: "Lan", style: "", text: "Mẹ ơi." },
  ], cast, 4000).map(segment => segment.pauseAfter);
  expect(TURN_GAP).toBe(0.3);
  expect(pauses).toEqual([0, TURN_GAP, 0]);
});
