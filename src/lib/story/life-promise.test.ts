import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { clampLifeThumbText } from "./life-thumb";
import { titleHook } from "./life-title";
import { LIFE_PROMISE_LINE_LABEL, LIFE_THUMB_LINE_LABEL, keepPromiseThumbTexts, lifePromiseBlock, lifePromiseOf, lockPromiseOutline, offPromiseThumbTexts, promiseRoles, thumbKeepsPromise, type LifePromise } from "./life-promise";

/** Bộ từ vựng vai vế dùng cho test (mục ngắn, kho prompt thật không nạp trong test). */
const ROLE_LEXICON = {
  "life.role_compound": { list: ["mẹ chồng", "cha chồng", "con dâu", "con trai"] },
  "life.role_single": { list: ["vợ", "chồng", "mẹ", "cha", "con"] },
  "life.role_non_pairs": { list: ["con đường", "con số"] },
  "life.role_synonyms": { list: ["má=mẹ", "bố=cha"] },
  "life.role_short_forms": { list: ["mẹ chồng=mẹ", "cha chồng=cha", "con dâu=con", "con trai=con"] },
};

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), ...ROLE_LEXICON });
});

afterEach(() => {
  installPromptPack(buildFixturePack());
});

const TITLE = "Vợ Chồng Sống Chung 20 Năm, Đêm Ấy Chị Đọc Tin Nhắn Trong Điện Thoại Chồng";
const OUTLINE = [
  "Người kể: người vợ, xưng tôi",
  `${LIFE_PROMISE_LINE_LABEL}: Người vợ đứng giữa bếp, cầm điện thoại chồng, đọc tin nhắn của một người đàn bà lạ.`,
  `${LIFE_THUMB_LINE_LABEL}: VỢ CŨ TRỞ VỀ`,
  "- biến cố mở đầu",
].join("\n");

describe("lifePromiseOf — AC-1 đọc lời hứa đã khoá", () => {
  it("đọc 2 dòng có nhãn trong dàn ý", () => {
    const promise = lifePromiseOf({ title: TITLE, outline: OUTLINE });
    expect(promise.title).toBe(TITLE);
    expect(promise.scene).toContain("đọc tin nhắn của một người đàn bà lạ");
    expect(promise.thumbText).toBe("VỢ CŨ TRỞ VỀ");
    expect(promise.roles).toEqual(expect.arrayContaining(["vợ", "chồng"]));
  });

  it("dòng đầu gạch đầu dòng / khác hoa thường vẫn nhận ra", () => {
    const promise = lifePromiseOf({ title: TITLE, outline: "- lời hứa: Cảnh căng nhất.\n* chữ thumbnail: Chồng Giấu Gì" });
    expect(promise.scene).toBe("Cảnh căng nhất.");
    expect(promise.thumbText).toBe("Chồng Giấu Gì");
  });

  it("truyện cũ thiếu 2 dòng: scene = title, thumbText = null (fallback, không ném)", () => {
    const promise = lifePromiseOf({ title: TITLE, outline: "Người kể: tôi\n- biến cố" });
    expect(promise).toEqual({ title: TITLE, scene: TITLE, thumbText: null, roles: promiseRoles(TITLE) });
  });

  it("dòng nhãn rỗng coi như thiếu", () => {
    const promise = lifePromiseOf({ title: TITLE, outline: `${LIFE_PROMISE_LINE_LABEL}:   \n${LIFE_THUMB_LINE_LABEL}:` });
    expect(promise.scene).toBe(TITLE);
    expect(promise.thumbText).toBeNull();
  });
});

describe("promiseRoles — vai vế trong chuỗi", () => {
  it("vai ghép không bị đếm thành vai đơn", () => {
    expect(promiseRoles("Mẹ chồng đuổi con dâu ra khỏi nhà")).toEqual(["mẹ chồng", "con dâu"]);
  });

  it("vợ chồng: hai vai đơn, không có mẹ", () => {
    expect(promiseRoles("Vợ chồng cãi nhau bên mâm cơm")).toEqual(["vợ", "chồng"]);
  });

  it("cách gọi miền Nam / thân mật quy về cùng vai: má = mẹ, bố = cha", () => {
    expect(promiseRoles("Má giấu bệnh, bố chồng không biết")).toEqual(["mẹ", "cha chồng"]);
  });

  it("thumbnail 'MÁ GIẤU BỆNH TIM' đúng lời hứa của tiêu đề 'Mẹ Nuôi…' (video #10013)", () => {
    const mother = lifePromiseOf({ title: "Mẹ Nuôi Nhặt Đứa Bé Bên Bến Đò 28 Năm Trước, Ngày Con Trở Về Mở Hộp Bánh Quy", outline: "" });
    expect(thumbKeepsPromise("MÁ GIẤU BỆNH TIM", mother)).toBe(true);
  });

  it("không trùng lặp và bỏ qua từ không phải vai", () => {
    expect(promiseRoles("Người cha, người cha lại về quê")).toEqual(["cha"]);
    expect(promiseRoles("Chiếc hộp nằm dưới gầm giường")).toEqual([]);
  });
});

describe("thumbKeepsPromise — AC-7 chữ thumbnail chỉ dùng vai vế của lời hứa", () => {
  let promise: LifePromise;

  beforeEach(() => {
    promise = lifePromiseOf({ title: TITLE, outline: OUTLINE });
  });

  it("MẸ ÉP TÁI HỢP lệch lời hứa vợ–chồng", () => {
    expect(thumbKeepsPromise("MẸ ÉP TÁI HỢP", promise)).toBe(false);
  });

  it("VỢ CŨ TRỞ VỀ giữ lời hứa", () => {
    expect(thumbKeepsPromise("VỢ CŨ TRỞ VỀ", promise)).toBe(true);
  });

  it("chữ không nhắc vai vế nào thì không vi phạm", () => {
    expect(thumbKeepsPromise("TIN NHẮN LẠ", promise)).toBe(true);
  });

  it("lời hứa có mẹ chồng thì MẸ CHỒNG hợp lệ và MẸ đơn cũng hợp lệ, nhưng CHỒNG thì không (vế khác)", () => {
    const mil = lifePromiseOf({ title: "Mẹ Chồng Đuổi Con Dâu Ra Khỏi Nhà Giữa Đêm", outline: "" });
    expect(thumbKeepsPromise("MẸ CHỒNG PHŨ PHÀNG", mil)).toBe(true);
    expect(thumbKeepsPromise("MẸ ĐUỔI DÂU", mil)).toBe(true);
    expect(thumbKeepsPromise("VỢ CHỒNG LY HÔN", mil)).toBe(false);
  });

  it("lời hứa không có vai nào thì không thể kết luận lệch", () => {
    expect(thumbKeepsPromise("MẸ ÉP", { roles: [] })).toBe(true);
  });
});

describe("lockPromiseOutline — AC-1 dàn ý mới sinh có lời hứa + chữ thumbnail đúng vai", () => {
  const draftOf = (extra: string) => ({ title: TITLE, outline: `Người kể: người vợ\n${extra}\n- biến cố` });

  it("đủ 2 dòng, chữ đúng vai → giữ nguyên, không cảnh báo", () => {
    const draft = draftOf(`${LIFE_PROMISE_LINE_LABEL}: Chị đọc tin nhắn.\n${LIFE_THUMB_LINE_LABEL}: VỢ CŨ TRỞ VỀ`);
    expect(lockPromiseOutline(draft)).toEqual({ outline: draft.outline, warnings: [] });
  });

  it("chữ thumbnail sai vai (MẸ ÉP TÁI HỢP cho truyện vợ–chồng) → bỏ dòng chữ, cảnh báo, giữ dàn ý", () => {
    const draft = draftOf(`${LIFE_PROMISE_LINE_LABEL}: Chị đọc tin nhắn.\n${LIFE_THUMB_LINE_LABEL}: MẸ ÉP TÁI HỢP`);
    const locked = lockPromiseOutline(draft);
    expect(locked.outline).not.toContain(LIFE_THUMB_LINE_LABEL);
    expect(locked.outline).toContain(`${LIFE_PROMISE_LINE_LABEL}: Chị đọc tin nhắn.`);
    expect(locked.warnings).toHaveLength(1);
    expect(locked.warnings[0]).toContain("MẸ ÉP TÁI HỢP");
  });

  it("chữ thumbnail trái luật độ dài (1 từ) → bỏ dòng chữ", () => {
    const draft = draftOf(`${LIFE_PROMISE_LINE_LABEL}: Chị đọc tin nhắn.\n${LIFE_THUMB_LINE_LABEL}: VỢ`);
    expect(lockPromiseOutline(draft).outline).not.toContain(LIFE_THUMB_LINE_LABEL);
  });

  it("thiếu cả 2 dòng → cảnh báo cho từng dòng thiếu, dàn ý không đổi", () => {
    const draft = draftOf("");
    const locked = lockPromiseOutline(draft);
    expect(locked.outline).toBe(draft.outline);
    expect(locked.warnings).toHaveLength(2);
  });
});

describe("keepPromiseThumbTexts — AC-7 chữ thumbnail của meta AI giữ đúng cặp vai của lời hứa", () => {
  let promise: LifePromise;

  beforeEach(() => {
    promise = lifePromiseOf({ title: TITLE, outline: OUTLINE });
  });

  const meta = (text: string, confront?: string, reversal?: string) => ({
    thumbnailText: text,
    ...(confront === undefined ? {} : { thumbnailTextConfront: confront }),
    ...(reversal === undefined ? {} : { thumbnailTextReversal: reversal }),
  });

  it("offPromiseThumbTexts liệt kê đúng chữ lệch vai vế", () => {
    expect(offPromiseThumbTexts(meta("MẸ ÉP TÁI HỢP", "VỢ CŨ TRỞ VỀ", "CON TRAI ĐÒI NHÀ"), promise)).toEqual(["MẸ ÉP TÁI HỢP", "CON TRAI ĐÒI NHÀ"]);
    expect(offPromiseThumbTexts(meta("VỢ CŨ TRỞ VỀ"), promise)).toEqual([]);
  });

  it("phương án sai bị thay bằng phương án đúng còn lại", () => {
    const kept = keepPromiseThumbTexts(meta("MẸ ÉP TÁI HỢP", "CHỒNG GIẤU GÌ", "TIN NHẮN LẠ"), promise);
    expect(kept).toEqual(meta("CHỒNG GIẤU GÌ", "CHỒNG GIẤU GÌ", "TIN NHẮN LẠ"));
  });

  it("không còn phương án đúng → dùng chữ đã chốt ở dàn ý (promise.thumbText)", () => {
    const kept = keepPromiseThumbTexts(meta("MẸ ÉP TÁI HỢP", "CON TRAI ĐÒI NHÀ"), promise);
    expect(kept).toEqual(meta("VỢ CŨ TRỞ VỀ", "VỢ CŨ TRỞ VỀ"));
  });

  it("không có thumbText ở dàn ý → clampLifeThumbText(titleHook(title))", () => {
    const noThumb = lifePromiseOf({ title: TITLE, outline: "Người kể: tôi" });
    const kept = keepPromiseThumbTexts(meta("MẸ ÉP TÁI HỢP"), noThumb);
    expect(kept.thumbnailText).toBe(clampLifeThumbText(titleHook(TITLE)));
    expect(thumbKeepsPromise(kept.thumbnailText, noThumb)).toBe(true);
  });

  it("mọi chữ đã đúng thì giữ nguyên", () => {
    const ok = meta("VỢ CŨ TRỞ VỀ", "CHỒNG GIẤU GÌ", "TIN NHẮN LẠ");
    expect(keepPromiseThumbTexts(ok, promise)).toEqual(ok);
  });
});

describe("lifePromiseBlock — khối LỜI HỨA ĐÃ KHOÁ dùng chung writer / meta / thumbnail", () => {
  it("có tiêu đề, cảnh, vai vế và chữ thumbnail đã chốt", () => {
    const block = lifePromiseBlock(lifePromiseOf({ title: TITLE, outline: OUTLINE }));
    expect(block).toContain("LỜI HỨA ĐÃ KHOÁ");
    expect(block).toContain(TITLE);
    expect(block).toContain("đọc tin nhắn của một người đàn bà lạ");
    expect(block).toContain("vợ, chồng");
    expect(block).toContain("VỢ CŨ TRỞ VỀ");
  });

  it("thiếu chữ thumbnail thì không in dòng chữ", () => {
    expect(lifePromiseBlock(lifePromiseOf({ title: TITLE, outline: "" }))).not.toContain("Chữ thumbnail");
  });
});

describe("vai đơn khớp theo từ, không khớp nhầm trong từ ghép (review minor)", () => {
  it("'đàn bà', 'đàn ông', 'con đường', 'con số' không phải vai vế", () => {
    expect(promiseRoles("Đàn bà độc ác chặn con đường về quê, con số 28 năm")).toEqual([]);
    expect(promiseRoles("Đàn ông bỏ nhà đi")).toEqual([]);
  });

  it("thumbnail 'ĐÀN BÀ ĐỘC ÁC' không bị coi lệch vai ở truyện vợ–chồng", () => {
    const promise = lifePromiseOf({ title: TITLE, outline: OUTLINE });
    expect(thumbKeepsPromise("ĐÀN BÀ ĐỘC ÁC", promise)).toBe(true);
  });

  it("lời hứa có 'con đường' không nới vai 'con'", () => {
    const promise = lifePromiseOf({ title: "Chồng Bỏ Vợ Trên Con Đường Về Quê", outline: "" });
    expect(promise.roles).toEqual(expect.arrayContaining(["chồng", "vợ"]));
    expect(promise.roles).not.toContain("con");
  });
});
