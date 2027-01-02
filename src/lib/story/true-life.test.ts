import type { VideoMeta } from "@/db/schema";
import { describe, expect, it } from "vitest";
import { AI_NOTE } from "@/lib/seo-optimize";
import { FICTION_NOTICE } from "./constants/life-publication.constant";
import { DESCRIPTION_BYTE_LIMIT } from "./constants/visual-format.constant";
import { isTrueLifeWriterOn, trueLifeDescription, carryTrueLifeMeta } from "./true-life";

const sources = ["https://bao-mot.vn/a", "https://bao-hai.com.vn/c"];
const fiction = `Người mẹ bán vé số nuôi con.\n\n${AI_NOTE}\n\n${FICTION_NOTICE}\nĐây là tác phẩm hư cấu.\nPhỏng theo một chuyện cũ.`;
const meta = (description: string): VideoMeta => ({ title: "Tựa", description, shortTitle: "Tựa", shortDescription: description, tags: [] as string[] });

describe("mô tả video chuyện có thật", () => {
  it("AC-5: có danh sách nguồn báo, ghi chú giọng và ảnh AI, không câu nhận hư cấu", () => {
    const description = trueLifeDescription({ description: fiction, sources });

    for (const url of sources) expect(description).toContain(url);
    expect(description).toContain(AI_NOTE);
    expect(description).not.toMatch(/hư cấu|phóng tác|phỏng theo/i);
    expect(description).toContain("Người mẹ bán vé số nuôi con.");
  });

  it("AC-5: chỉ bỏ câu nhận hư cấu, giữ các câu khác cùng đoạn và không cắt địa chỉ", () => {
    const paragraph = "Bà bán vé số suốt 20 năm. Đây là tác phẩm hư cấu! Con bà đã đỗ đại học. Xem thêm https://bao-ba.vn/tin.hay?x=1.html nhé.";

    const description = trueLifeDescription({ description: paragraph, sources });

    expect(description).toContain("Bà bán vé số suốt 20 năm. Con bà đã đỗ đại học. Xem thêm https://bao-ba.vn/tin.hay?x=1.html nhé.");
    expect(description).not.toContain("hư cấu");
  });

  it("AC-5: thêm ghi chú AI khi thiếu, giữ trong giới hạn byte và không cắt mất nguồn", () => {
    const description = trueLifeDescription({ description: "Đoạn dài ".repeat(900), sources });

    expect(Buffer.byteLength(description, "utf8")).toBeLessThanOrEqual(DESCRIPTION_BYTE_LIMIT);
    expect(description).toContain(AI_NOTE);
    expect(description).toContain(sources[1]);
  });

  it("AC-5: áp hai lần vẫn y nguyên", () => {
    const once = trueLifeDescription({ description: fiction, sources });

    expect(trueLifeDescription({ description: once, sources })).toBe(once);
  });
});

describe("dấu chuyện có thật qua lượt dựng", () => {
  const trueLife = { key: "a", sources };

  it("AC-6: meta dựng lại vẫn còn dấu trueLife và mô tả đã sửa", () => {
    const rebuilt = carryTrueLifeMeta({ meta: meta(fiction), priorMeta: { ...meta(""), trueLife } });

    expect(rebuilt.trueLife).toEqual(trueLife);
    expect(rebuilt.description).toContain(sources[0]);
    expect(rebuilt.shortDescription).not.toMatch(/hư cấu|phóng tác|phỏng theo/i);
  });

  it("AC-9: video không có dấu thì meta giữ nguyên", () => {
    const untouched = meta(fiction);

    expect(carryTrueLifeMeta({ meta: untouched, priorMeta: meta("") })).toEqual(untouched);
    expect(carryTrueLifeMeta({ meta: untouched, priorMeta: null })).toEqual(untouched);
  });
});

describe("công tắc", () => {
  it("AC-9: chỉ bật khi enabled đúng bằng true", () => {
    expect(isTrueLifeWriterOn({ enabled: true })).toBe(true);
    for (const value of [undefined, null, {}, { enabled: false }, { enabled: "true" }, true]) {
      expect(isTrueLifeWriterOn(value)).toBe(false);
    }
  });
});
