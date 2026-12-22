// Định hướng sáng tác chuyện đời — NGUỒN DUY NHẤT cho dàn ý, Story Architect, Script Doctor và phần định hướng của Writer.
// Chỉ định hướng sáng tác, cấu trúc xung đột, hành trình cảm xúc, khả năng hành động của nhân vật và tiêu chuẩn kiểm duyệt;
// quy định văn phong nằm ở life.ts.
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import { lifeOverusedObjects } from "./life-anti-template";

const PERCENT = 100;

/** Nhãn đầu dòng của 7 điều mỗi dàn ý phải xác định về người gây xung đột (khớp thứ tự gợi ý trong kho prompt). */
export const LIFE_CONFLICT_FIELD_DEFS = [
  { id: "agent", label: "Người gây xung đột" },
  { id: "action", label: "Hành động gây xung đột" },
  { id: "motive", label: "Động cơ" },
  { id: "benefit", label: "Lợi ích" },
  { id: "weakness", label: "Điểm yếu" },
  { id: "consequence", label: "Hậu quả" },
  { id: "response", label: "Phản ứng" },
] as const;

/** 7 điều mỗi dàn ý phải xác định về người gây xung đột; `label` là đầu dòng trong dàn ý, `hint` lấy từ kho prompt. */
export function lifeConflictFields(): { id: string; label: string; hint: string }[] {
  const hints = promptList(LifePromptKey.ConflictHints);

  return LIFE_CONFLICT_FIELD_DEFS.map((field, index) => ({ ...field, hint: hints[index] }));
}

/** Mã cơ chế cao trào theo thứ tự nhãn trong kho prompt. */
export const LIFE_CLIMAX_MECHANISM_IDS = [
  "phan-khang",
  "tu-thua",
  "tu-bo-loi-ich",
  "vi-the-moi",
  "mat-ung-ho",
  "dao-chieu",
  "doi-dien-hau-qua",
  "roi-doc-hai",
  "chung-minh-bang-hanh-dong",
] as const;

/** Cơ chế cao trào, luân phiên giữa các truyện liền nhau. */
export function lifeClimaxMechanisms(): { id: string; label: string }[] {
  const labels = promptList(LifePromptKey.ClimaxLabels);

  return LIFE_CLIMAX_MECHANISM_IDS.map((id, index) => ({ id, label: labels[index] }));
}

/** Mã nhóm nội dung và cờ ưu tiên theo thứ tự nhãn/đề tài trong kho prompt. */
const CONTENT_GROUP_DEFS = [
  { id: "gia-dinh", priority: true },
  { id: "hon-nhan", priority: true },
  { id: "me-chong-nang-dau", priority: true },
  { id: "anh-chi-em", priority: false },
  { id: "hang-xom", priority: false },
  { id: "cong-viec", priority: false },
  { id: "kinh-doanh", priority: false },
  { id: "tinh-ban", priority: false },
  { id: "tuoi-gia", priority: false },
  { id: "xa-hoi", priority: false },
] as const;

/** Mã các nhóm nội dung, dùng cho schema zod dựng lúc import (không cần kho prompt). */
export const LIFE_CONTENT_GROUP_IDS = CONTENT_GROUP_DEFS.map((group) => group.id);

/** Nhóm nội dung — luân phiên để không làm liên tục tranh nhà/đất/mẹ mất/con bất hiếu. `priority`: họ đề tài thắng theo số liệu YouTube. */
export function lifeContentGroups(): { id: string; label: string; themes: string; priority: boolean }[] {
  const labels = promptList(LifePromptKey.GroupLabels);
  const themes = promptList(LifePromptKey.GroupThemes);

  return CONTENT_GROUP_DEFS.map((group, index) => ({ id: group.id, label: labels[index], themes: themes[index], priority: group.priority }));
}

/** Tỷ lệ truyện của một lứa thuộc ba nhóm ưu tiên; phần còn lại rải các nhóm khác. */
export const LIFE_PRIORITY_GROUP_SHARE = 0.5;
/** Tỷ lệ tối đa truyện của một lứa dùng mô-típ bí mật qua di vật/lá thư/nhật ký/đồ vật. */
export const LIFE_RELIC_MAX_SHARE = 1 / 3; // clean-scan-allow: phân số 1/3 nguyên văn định hướng
/** Số phương án Architect tối đa (trên 5) dùng mô-típ di vật. */
export const LIFE_RELIC_MAX_DIRECTIONS = 1;

/** Cụm nhận ra truyện dựa vào bí mật qua di vật/lá thư/nhật ký/đồ vật trong dàn ý. */
export function lifeRelicCues(): string[] {
  const cues = promptList(LifePromptKey.RelicCues);

  return [...cues, ...lifeOverusedObjects()];
}

/**
 * Mô-típ cấm/hạn chế. `cues`: từ khoá nhận ra trong nội dung; `relic`: nhóm "bí mật qua di vật" (tối đa 1/5 phương án, ≤1/3 lứa dàn ý).
 * Architect tự khai id hướng dính, `pickLifeDirection` loại hướng dính (trừ khi cả 5 đều dính).
 */
/** Mã, cờ di vật của mô-típ cấm/hạn chế theo thứ tự nhãn/từ khoá trong kho prompt. */
const FORBIDDEN_TROPE_DEFS = [
  { id: "benh-nan-giau-con", relic: false },
  { id: "thu-long-gia-ngheo", relic: false },
  { id: "mat-tri-nho", relic: false },
  { id: "tom-bi-trao-con", relic: false },
  { id: "dai-gia-an-danh", relic: false },
  { id: "than-phan-bat-ngo", relic: false },
  { id: "nguoi-giau-giai-cuu", relic: false },
  { id: "ke-xau-thu-nhan", relic: false },
  { id: "do-vat-hop-cu", relic: true },
  { id: "bi-mat-sau-tang", relic: true },
  { id: "di-chuc-bat-ngo", relic: true },
  { id: "thu-nguoi-da-mat", relic: true },
  { id: "so-tiet-kiem-giau", relic: true },
  { id: "hy-sinh-am-tham", relic: false },
] as const;

/** Mã mô-típ lấy từ khoá nhận ra theo bộ đồ vật quá tay thay vì danh sách riêng. */
const OVERUSED_OBJECT_TROPE_ID = "do-vat-hop-cu";

/** Dấu ngăn các từ khoá trong một mục của danh sách từ khoá mô-típ. */
const TROPE_CUE_SEPARATOR = "|";

/**
 * Mô-típ cấm/hạn chế. `cues`: từ khoá nhận ra trong nội dung; `relic`: nhóm "bí mật qua di vật" (tối đa 1/5 phương án, ≤1/3 lứa dàn ý).
 * Architect tự khai id hướng dính, `pickLifeDirection` loại hướng dính (trừ khi cả 5 đều dính).
 */
export function lifeForbiddenTropes(): { id: string; label: string; cues: string[]; relic: boolean }[] {
  const labels = promptList(LifePromptKey.TropeLabels);
  const cueRows = promptList(LifePromptKey.TropeCues);

  const overusedObjects = lifeOverusedObjects();
  const cuesOf = (trope: { id: string }, index: number): string[] => {
    if (trope.id === OVERUSED_OBJECT_TROPE_ID) return overusedObjects;

    return cueRows[index].split(TROPE_CUE_SEPARATOR);
  };
  const tropes = FORBIDDEN_TROPE_DEFS.map((trope, index) => ({ id: trope.id, label: labels[index], cues: cuesOf(trope, index), relic: trope.relic }));

  return tropes;
}

/**
 * Tỷ lệ độ dài 5 hồi theo thứ tự (cộng 100).
 * Dồn kịch tính lên nửa đầu: bất công + sỉ nhục 0–20%, phản bội/bí mật 20–37%, chạm đáy 37–46%,
 * nhân vật chính ra tay từ ~46% (≈ phút 30 của bản ~65 phút), nhân quả và hậu truyện 80–100%.
 */
export const LIFE_ACT_SHARES: number[] = [20, 17, 9, 34, 20];

/**
 * Số hồi (đếm từ 1) của vị trí nằm ở `percent`% độ dài truyện, theo tỷ lệ tích luỹ LIFE_ACT_SHARES.
 * @param percent - Vị trí theo phần trăm độ dài truyện; ngoài 0-100 vẫn trả hồi đầu hoặc hồi cuối.
 * @returns Số hồi từ 1 đến số hồi của truyện.
 */
export function lifeActOfPercent(percent: number): number {
  let boundary = 0;
  for (const [index, share] of LIFE_ACT_SHARES.entries()) {
    boundary += share;
    if (percent < boundary) {
      return index + 1;
    }
  }

  return LIFE_ACT_SHARES.length;
}

/** Một dòng mô tả hồi `index`: tên, tỷ lệ, (tuỳ chọn) số từ và khung nhịp lấy từ kho prompt. */
function actLine(index: number, words?: number): string {
  const name = promptList(LifePromptKey.ActNames)[index];
  const brief = promptList(LifePromptKey.ActBriefs)[index];
  const share = LIFE_ACT_SHARES[index];
  const size = words === undefined ? "" : `, ≈${words} từ`;

  const line = `HỒI ${index + 1} — ${name} (${share}%${size}): ${brief}`;

  return line;
}

/** Số từ mỗi hồi của truyện dài `target` từ, theo LIFE_ACT_SHARES. */
export function lifeActWords(target: number): number[] {
  const toWords = (share: number): number => {
    const exact = (target * share) / PERCENT;

    return Math.round(exact);
  };

  return LIFE_ACT_SHARES.map(toWords);
}

/** 5 hồi kèm tỷ lệ (khung nhịp — nội dung đi theo cốt truyện riêng). */
export function lifeActs(): string[] {
  return LIFE_ACT_SHARES.map((_share, index) => actLine(index));
}

/** 5 hồi kèm số từ ước tính cho truyện dài `target` từ (prompt viết truyện). */
export function lifeActLines(target: number): string[] {
  const words = lifeActWords(target);

  return words.map((count, index) => actLine(index, count));
}

/** Dấu nối các phần tử trong danh sách đưa vào luật. */
const LIST_JOINER = "; ";

/** Danh sách nhãn cơ chế cao trào, nối bằng dấu chấm phẩy. */
function mechanismList(): string {
  const labels = lifeClimaxMechanisms().map((mechanism) => mechanism.label);

  return labels.join(LIST_JOINER);
}

/** Danh sách nhóm nội dung kèm đề tài. */
function groupList(): string {
  const entries = lifeContentGroups().map((group) => `${group.label} (${group.themes})`);

  return entries.join(LIST_JOINER);
}

/** Danh sách 7 điều về người gây xung đột kèm gợi ý. */
function conflictList(): string {
  const entries = lifeConflictFields().map((field) => `${field.label} (${field.hint})`);

  return entries.join(LIST_JOINER);
}

/** Bản sắc + hành trình cảm xúc: nền chung cho mọi prompt sáng tác. */
export function lifeIdentityRule(): string {
  const arc = promptText(LifePromptKey.EmotionArc);

  return promptText(LifePromptKey.IdentityRule, { arc });
}

/** Nhân vật chính chủ động. */
export function lifeProtagonistRule(): string {
  return promptText(LifePromptKey.ProtagonistRule);
}

/** Người gây xung đột. */
export function lifeConflictRule(): string {
  return promptText(LifePromptKey.ConflictRule, { conflictList: conflictList() });
}

/** Đối đầu và leo thang. */
export function lifeEscalationRule(): string {
  return promptText(LifePromptKey.EscalationRule);
}

/** Kiểm soát mô-típ lặp + đa dạng cơ chế cao trào. */
export function lifeMotifRule(): string {
  const tropeList = promptText(LifePromptKey.TropeList);
  const maxDirections = String(LIFE_RELIC_MAX_DIRECTIONS);

  return promptText(LifePromptKey.MotifRule, { maxDirections, tropeList, mechanismList: mechanismList() });
}

/** Đa dạng nhóm nội dung giữa các truyện. */
export function lifeGroupRule(): string {
  const sharePercent = String(LIFE_PRIORITY_GROUP_SHARE * PERCENT);

  return promptText(LifePromptKey.GroupRule, { groupList: groupList(), sharePercent });
}

/** Định hướng cho dàn ý và Story Architect: bản sắc, nhân vật chính, người gây xung đột, leo thang, mô-típ, nhóm nội dung. */
export function lifeDirectionBrief(): string {
  const rules = [lifeIdentityRule(), lifeProtagonistRule(), lifeConflictRule(), lifeEscalationRule(), lifeMotifRule(), lifeGroupRule()];

  return rules.join("\n- ");
}

/** Phần định hướng/cảm xúc/nhân vật trong system prompt Writer (không đụng văn phong). */
export function lifeWriterDirection(): string {
  const direction = `${lifeIdentityRule()} ${lifeProtagonistRule()}`;

  return direction;
}

/** Mã các lỗi loại ngay của Script Doctor, theo thứ tự nhãn trong kho prompt. */
export const LIFE_DISQUALIFIER_IDS = [
  "dung-yen-15-phut",
  "bi-chui-suot-truyen",
  "phan-dien-ngu",
  "keo-dai-mau-thuan",
  "phu-thuoc-twist-cuoi",
  "doi-ten-thanh-truyen-khac",
  "ket-bai-giang",
] as const;

/** Mã một lỗi loại ngay. */
export type LifeDisqualifierId = (typeof LIFE_DISQUALIFIER_IDS)[number];

/** Danh sách "loại ngay" của Script Doctor: lỗi nặng, dính một mục là trượt. */
export function lifeDisqualifiers(): { id: LifeDisqualifierId; label: string }[] {
  const labels = promptList(LifePromptKey.DisqualifierLabels);

  return LIFE_DISQUALIFIER_IDS.map((id, index) => ({ id, label: labels[index] }));
}

/** Bộ chuẩn văn phong đầy đủ cho Writer và Doctor. */
export function lifeStyleMaster(): string {
  return promptText(LifePromptKey.StyleMaster);
}

/** Bộ chuẩn văn phong rút gọn kèm ví dụ trái ngược. */
export function lifeStyleCompact(): string {
  return promptText(LifePromptKey.StyleCompact);
}
