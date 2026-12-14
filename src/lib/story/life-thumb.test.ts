import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import {
  clampLifeThumbText, fixMetaThumbNumbers, fixThumbNumbers, LIFE_THUMB_MAX_CHARS, LIFE_THUMB_MAX_WORDS, LIFE_THUMB_LAYOUT, lifeThumbStyle, lifeThumbPrompts, lifeThumbRequest, lifeThumbTextRule, lifeThumbTextProblems, lifeThumbTexts, thumbNumbersOk, thumbRepeatsTitle, unknownThumbNumbers,
} from "./life-thumb";
import { THUMB_IDS } from "../../../pipeline/thumb-plan";

/** Đơn vị số thumbnail dùng cho test (nguồn regex nối bằng `|`). */
const NUMBER_UNITS = { t: "năm|tuổi" };

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), "life.thumb_number_units": NUMBER_UNITS });
});

afterEach(() => {
  installPromptPack(buildFixturePack());
});

describe("chữ thumbnail ≤ 4 từ, ≤ 16 ký tự", () => {
  it("ép về IN HOA, bỏ từ thừa ở cuối", () => {
    expect(clampLifeThumbText("con dâu đuổi mẹ chồng ra khỏi nhà")).toBe("CON DÂU ĐUỔI MẸ");
  });
  it("vượt 16 ký tự thì bỏ bớt từ cuối", () => {
    const out = clampLifeThumbText("Chồng giấu vợ ba mươi năm trời");
    expect(out.length).toBeLessThanOrEqual(LIFE_THUMB_MAX_CHARS);
    expect(out.split(" ").length).toBeLessThanOrEqual(LIFE_THUMB_MAX_WORDS);
    expect(out).toBe("CHỒNG GIẤU VỢ BA");
  });
  it("chữ đã đúng luật giữ nguyên; bỏ dấu ngoặc / chấm", () => {
    expect(clampLifeThumbText('"Mẹ bán nhà."')).toBe("MẸ BÁN NHÀ");
  });
  it("một từ dài quá 16 ký tự vẫn giữ (không cắt giữa từ)", () => {
    expect(clampLifeThumbText("Nghiêmtrọngquámức!!")).toBe("NGHIÊMTRỌNGQUÁMỨC!!");
  });
  it("chỉ một khối chữ: nhiều dòng / nhiều khối chỉ giữ khối đầu (#10013 có 3 khối)", () => {
    expect(clampLifeThumbText("Mẹ bị đuổi\nCON DÂU ĐỘC ÁC\nSAU 20 NĂM")).toBe("MẸ BỊ ĐUỔI");
    expect(clampLifeThumbText("Mẹ bán nhà | con khóc")).toBe("MẸ BÁN NHÀ");
    expect(clampLifeThumbText("  \nMẹ bán nhà")).toBe("MẸ BÁN NHÀ");
  });
});

describe("lifeThumbTextProblems: 1 khối, 2–4 từ", () => {
  it("chữ đúng luật → không lỗi", () => {
    expect(lifeThumbTextProblems("MẸ BÁN NHÀ")).toEqual([]);
    expect(lifeThumbTextProblems("CON DÂU ĐUỔI MẸ")).toEqual([]);
  });
  it("một từ, quá 4 từ, nhiều khối → báo đúng lỗi", () => {
    expect(lifeThumbTextProblems("NHÀ")).toEqual(["ít hơn 2 từ"]);
    expect(lifeThumbTextProblems("MẸ BỊ CON DÂU ĐUỔI RA")).toEqual(["quá 4 từ"]);
    expect(lifeThumbTextProblems("MẸ BỊ ĐUỔI\nSAU 20 NĂM")).toContain("nhiều hơn 1 khối chữ");
  });
  it("luật prompt đòi MỘT khối chữ 2–3 từ bên phải, mặt bên trái", () => {
    expect(lifeThumbTextRule()).toContain("[life.thumb_text_rule]");
    expect(lifeThumbTextRule()).toContain(String(LIFE_THUMB_MAX_WORDS));
    expect(lifeThumbTextRule()).toContain(String(LIFE_THUMB_MAX_CHARS));
  });
});

describe("chữ thumbnail không lặp ý tiêu đề", () => {
  const title = "Mẹ 62 Tuổi Bị Con Dâu Đuổi Khỏi Nhà Giữa Đêm, Bàng Hoàng";
  it("lặp phần lớn từ tiêu đề → true", () => expect(thumbRepeatsTitle("CON DÂU ĐUỔI MẸ", title)).toBe(true));
  it("nói mặt khác của chuyện → false", () => expect(thumbRepeatsTitle("3 CON IM LẶNG", title)).toBe(false));
});

describe("3 phương án khung hình", () => {
  it("a đối đầu cả hai người, b cận mặt cầm đồ vật, c mặt kẻ sai sững sờ không lộ", () => {
    expect(lifeThumbStyle().a).toContain("[life.thumb_style_a]");
    expect(lifeThumbStyle().b).toContain("[life.thumb_style_b]");
    expect(lifeThumbStyle().c).toContain("[life.thumb_style_c]");
    expect(Object.keys(lifeThumbStyle()).sort()).toEqual([...THUMB_IDS]);
  });

  it("prompt theo phương án; thiếu thì dùng prompt chính", () => {
    expect(lifeThumbPrompts({ thumbnailPrompt: "B", thumbnailPromptConfront: "A", thumbnailPromptReversal: "C" })).toEqual({ a: "A", b: "B", c: "C" });
    expect(lifeThumbPrompts({ thumbnailPrompt: "B" })).toEqual({ a: "B", b: "B", c: "B" });
  });
});

describe("con số trên thumbnail phải khớp tiêu đề/dàn ý", () => {
  const facts = { title: "Con Bị Bỏ Ở Bến Đò, 28 Năm Sau Tôi Đi Tìm Mẹ Ruột", chapterTitle: "Mẹ Nuôi Nhặt Đứa Bé 28 Năm Trước", outline: "Bà Năm 70 tuổi bán bánh lá dừa" };
  it("số có trong tiêu đề/dàn ý → hợp lệ", () => {
    expect(unknownThumbNumbers("MẸ GIẤU 28 NĂM", facts)).toEqual([]);
    expect(unknownThumbNumbers("BÀ 70 TUỔI", facts)).toEqual([]);
  });
  it("số lạ (21) → bị phát hiện", () => expect(unknownThumbNumbers("MẸ GIẤU 21 NĂM", facts)).toEqual(["21"]));
  it("số lạ bị bỏ cùng đơn vị, không thay bằng số tiêu đề (tránh \"60 tuổi\")", () => {
    expect(fixThumbNumbers("MẸ GIẤU 21 NĂM", facts)).toBe("MẸ GIẤU");
    expect(fixThumbNumbers("BÀ 60 TUỔI VẪN BÁN BÁNH", facts)).toBe("BÀ VẪN BÁN BÁNH");
  });
  it("chỉ bỏ số lạ, giữ số đúng", () => {
    expect(fixThumbNumbers("21 NĂM RỒI 28 NĂM", facts)).toBe("RỒI 28 NĂM");
  });
  it("không có số nào để thay thì bỏ số", () => {
    expect(fixThumbNumbers("MẸ GIẤU 21 NĂM", { title: "Tiêu đề", chapterTitle: "Chương", outline: "" })).toBe("MẸ GIẤU");
  });
  it("chữ không số hoặc số đúng giữ nguyên", () => expect(fixThumbNumbers("MẸ GIẤU 28 NĂM", facts)).toBe("MẸ GIẤU 28 NĂM"));
  it("kiểm tra cả 3 chữ; sửa cả 3 chữ", () => {
    const m = { thumbnailText: "MẸ GIẤU 21 NĂM", thumbnailTextConfront: "HỘP BÁNH QUY", thumbnailTextReversal: "SAU 99 NĂM" };
    expect(thumbNumbersOk(m, facts)).toBe(false);
    const fixed = fixMetaThumbNumbers(m, facts);
    expect(thumbNumbersOk(fixed, facts)).toBe(true);
    expect(fixed).toEqual({ thumbnailText: "MẸ GIẤU", thumbnailTextConfront: "HỘP BÁNH QUY", thumbnailTextReversal: "SAU" });
  });
});

describe("chữ thumbnail từng phương án", () => {
  it("thiếu chữ riêng thì dùng chữ chính; có thì ép luật", () => {
    expect(lifeThumbTexts({ thumbnailText: "Mẹ bán nhà" })).toEqual({ a: "MẸ BÁN NHÀ", b: "MẸ BÁN NHÀ", c: "MẸ BÁN NHÀ" });
    expect(lifeThumbTexts({ thumbnailText: "mẹ im lặng", thumbnailTextConfront: "con dâu đuổi mẹ chồng ra khỏi nhà", thumbnailTextReversal: "chồng giấu vợ" })).toEqual({ a: "CON DÂU ĐUỔI MẸ", b: "MẸ IM LẶNG", c: "CHỒNG GIẤU VỢ" });
  });
  it("phương án vi phạm (một từ) bị loại: dùng chữ hợp lệ của phương án chính", () => {
    expect(lifeThumbTexts({ thumbnailText: "mẹ im lặng", thumbnailTextConfront: "Sốc", thumbnailTextReversal: "chồng giấu vợ" })).toEqual({ a: "MẸ IM LẶNG", b: "MẸ IM LẶNG", c: "CHỒNG GIẤU VỢ" });
  });
  it("phương án chính vi phạm thì lấy phương án hợp lệ đầu tiên; không phương án nào hợp lệ thì giữ nguyên", () => {
    expect(lifeThumbTexts({ thumbnailText: "Sốc", thumbnailTextConfront: "mẹ bị đuổi", thumbnailTextReversal: "x" })).toEqual({ a: "MẸ BỊ ĐUỔI", b: "MẸ BỊ ĐUỔI", c: "MẸ BỊ ĐUỔI" });
    expect(lifeThumbTexts({ thumbnailText: "Sốc" })).toEqual({ a: "SỐC", b: "SỐC", c: "SỐC" });
  });
});

describe("prompt lifethumbs", () => {
  const req = lifeThumbRequest({ channel: "Kênh", videoTitle: "Tiêu đề 28 năm", chapterTitle: "Truyện", outline: "Bà Năm bán bánh; Bình thợ điện", summary: "tóm tắt", content: "nội dung", characterLook: "man, 28, electrician", textRule: "RULE" });
  it("có luật danh sách nhân vật, cấm thêm người mới, nêu rõ A/B/C", () => {
    expect(req.prompt).toContain("[life.thumb_request_prompt]");
    expect(req.prompt).toContain("[life.thumb_cast_rule]");
    expect(req.system).toContain("[life.thumb_request_system]");
  });
  it("đưa dàn ý và ngoại hình nhân vật chính vào prompt", () => {
    expect(req.prompt).toContain("Bà Năm bán bánh");
    expect(req.prompt).toContain("man, 28, electrician");
  });
  it("khung hình C là hai nhân vật chính, A là biến cố chính", () => {
    expect(lifeThumbStyle().c).toContain("[life.thumb_style_c]");
    expect(lifeThumbStyle().a).toContain("[life.thumb_style_a]");
  });
});

describe("bố cục thumbnail chuyện đời", () => {
  it("chữ luôn nằm bên phải, mặt người bên trái (chủ kênh chốt 12/12/2026)", () => {
    for (const id of THUMB_IDS) {
      expect(LIFE_THUMB_LAYOUT[id]).toBe("right");
      expect(lifeThumbStyle()[id]).toContain(`[life.thumb_style_${id}]`);
    }
  });
});

describe("luật chữ thumbnail theo lời hứa khoá (LIFE-OPENING-PROMISE AC-7)", () => {
  it("luật đòi vai vế CHỈ lấy từ cặp vai trong tiêu đề (video #8: tiêu đề vợ–chồng nhưng chữ 'mẹ ép tái hợp')", () => {
    expect(lifeThumbTextRule()).toContain("[life.thumb_text_rule]");
  });

  it("lifeThumbRequest đưa khối lời hứa khoá vào prompt khi có", () => {
    const request = lifeThumbRequest({ channel: "K", videoTitle: "T", chapterTitle: "T", outline: "o", summary: "s", content: "c", textRule: lifeThumbTextRule(), promiseBlock: "LỜI HỨA ĐÃ KHOÁ\n- Tiêu đề: T" });
    expect(request.prompt).toContain("LỜI HỨA ĐÃ KHOÁ");
  });
});
