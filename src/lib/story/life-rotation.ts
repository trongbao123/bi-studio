// Luân phiên cơ chế cao trào và nhóm nội dung giữa các truyện chuyện đời: đọc hai dòng thẻ trong dàn ý các truyện gần nhất,
// dựng khối "đã dùng gần đây" cho prompt dàn ý và kiểm tra một lứa dàn ý mới. Toàn hàm thuần.
import { bannedPhraseHits } from "./life-anti-template";
import { lifeMotifLabels, lifeOutlineMotifHits } from "./life-motif";
import {
  LIFE_CLIMAX_MECHANISMS,
  LIFE_CONFLICT_FIELDS,
  LIFE_CONTENT_GROUPS,
  LIFE_PRIORITY_GROUP_SHARE,
  LIFE_RELIC_CUES,
  LIFE_RELIC_MAX_SHARE,
} from "./life-direction";

/** Đầu dòng ghi cơ chế cao trào trong dàn ý. */
export const CLIMAX_LINE_LABEL = "Cơ chế cao trào";
/** Đầu dòng ghi nhóm nội dung trong dàn ý. */
export const GROUP_LINE_LABEL = "Nhóm nội dung";
/** Số truyện gần nhất được xét "đã dùng gần đây". */
export const LIFE_ROTATION_WINDOW = 5;
/** Lứa có từ ngần này truyện mới kiểm tỷ lệ nhóm ưu tiên (ít hơn thì tỷ lệ vô nghĩa). */
const PRIORITY_CHECK_MIN_STORIES = 4;
const PRIORITY_SHARE_TOLERANCE = 0.25;

type Tagged = { id: string; label: string };

/** Mã cơ chế cao trào và nhóm nội dung ghi trong một dàn ý; null = không có dòng hoặc không nhận ra giá trị. */
export type LifeOutlineTags = { climax: string | null; group: string | null };

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/[–—-]/g, "-").replace(/\s+/g, " ").trim();

function lineValue(outline: string, label: string): string | null {
  for (const line of outline.split("\n")) {
    const match = normalize(line).replace(/^[-•*\s]+/, "");
    const prefix = `${normalize(label)}:`;
    if (match.startsWith(prefix)) return match.slice(prefix.length).trim() || null;
  }
  return null;
}

function matchTag(value: string | null, items: readonly Tagged[]): string | null {
  if (!value) return null;
  return items.find((item) => value.includes(normalize(item.label)) || value.includes(item.id))?.id ?? null;
}

/** Đọc cơ chế cao trào và nhóm nội dung từ dàn ý. */
export function parseLifeOutlineTags(outline: string): LifeOutlineTags {
  return {
    climax: matchTag(lineValue(outline, CLIMAX_LINE_LABEL), LIFE_CLIMAX_MECHANISMS),
    group: matchTag(lineValue(outline, GROUP_LINE_LABEL), LIFE_CONTENT_GROUPS),
  };
}

const labelOf = (items: readonly Tagged[], id: string | null) => items.find((item) => item.id === id)?.label ?? null;
const distinctLabels = (items: readonly Tagged[], ids: readonly (string | null)[]) => [...new Set(ids.filter((id): id is string => id !== null))].map((id) => labelOf(items, id));

const PAIR_RULE = "Trong lứa không để hai truyện liền nhau cùng cơ chế cao trào hoặc cùng nhóm nội dung.";

/** Khối LUÂN PHIÊN cho prompt dàn ý: cơ chế/nhóm của truyện liền trước (cấm lặp) và những gì đã dùng gần đây, đọc từ dàn ý (cũ → mới). */
export function lifeRotationBlock(previousOutlines: readonly string[]): string {
  const recent = previousOutlines.slice(-LIFE_ROTATION_WINDOW).map(parseLifeOutlineTags);
  const last = recent.at(-1);
  const lines = ["LUÂN PHIÊN (đọc từ dàn ý các truyện gần nhất):"];
  const lastClimax = labelOf(LIFE_CLIMAX_MECHANISMS, last?.climax ?? null);
  const lastGroup = labelOf(LIFE_CONTENT_GROUPS, last?.group ?? null);
  if (lastClimax) lines.push(`- Truyện liền trước dùng cơ chế cao trào "${lastClimax}": truyện đầu của lứa này KHÔNG dùng lại.`);
  if (lastGroup) lines.push(`- Truyện liền trước thuộc nhóm "${lastGroup}": truyện đầu của lứa này KHÔNG cùng nhóm.`);
  const usedClimax = distinctLabels(LIFE_CLIMAX_MECHANISMS, recent.map((t) => t.climax));
  const usedGroups = distinctLabels(LIFE_CONTENT_GROUPS, recent.map((t) => t.group));
  if (usedClimax.length) lines.push(`- Cơ chế đã dùng gần đây: ${usedClimax.join("; ")} — ưu tiên cơ chế chưa dùng.`);
  if (usedGroups.length) lines.push(`- Nhóm đã dùng gần đây: ${usedGroups.join("; ")} — ưu tiên nhóm chưa dùng (vẫn giữ tỷ lệ nhóm ưu tiên).`);
  lines.push(`- ${PAIR_RULE}`);
  return lines.join("\n");
}

/** Một dàn ý nháp của lứa mới. */
export type LifeOutlineDraft = { title: string; outline: string };

const CHECKED_LINE_LABELS = [...LIFE_CONFLICT_FIELDS.map((f) => f.label), CLIMAX_LINE_LABEL, GROUP_LINE_LABEL];

/**
 * Lỗi của một lứa dàn ý: thiếu dòng 7 trường người gây xung đột / cơ chế cao trào / nhóm nội dung, hai truyện liền nhau (kể cả truyện
 * liền trước của series) trùng cơ chế hoặc nhóm, dính mô-típ lặp quá tay, quá 1/3 truyện dùng bí mật di vật, nhóm ưu tiên lệch quá xa 50%. Rỗng = hợp lệ.
 */
export function lifeOutlineDirectionIssues(drafts: readonly LifeOutlineDraft[], previousOutlines: readonly string[]): string[] {
  const issues: string[] = [];
  for (const draft of drafts) {
    const missing = CHECKED_LINE_LABELS.filter((label) => !lineValue(draft.outline, label));
    if (missing.length) issues.push(`"${draft.title}" thiếu dòng: ${missing.join(", ")}.`);
  }
  const tags = [...previousOutlines.slice(-1).map(parseLifeOutlineTags), ...drafts.map((d) => parseLifeOutlineTags(d.outline))];
  const firstDraft = tags.length - drafts.length;
  for (let i = Math.max(firstDraft, 1); i < tags.length; i++) {
    const title = drafts[i - firstDraft].title;
    if (tags[i].climax && tags[i].climax === tags[i - 1].climax) issues.push(`"${title}" trùng cơ chế cao trào với truyện liền trước.`);
    if (tags[i].group && tags[i].group === tags[i - 1].group) issues.push(`"${title}" trùng nhóm nội dung với truyện liền trước.`);
  }
  for (const { draft, motifs } of lifeOutlineMotifHits(drafts, previousOutlines)) {
    issues.push(`"${draft.title}" trùng mô-típ đã có ở hơn 2/5 truyện gần nhất: ${lifeMotifLabels(motifs).join("; ")}.`);
  }
  const relicCount = drafts.filter((d) => bannedPhraseHits(d.outline, LIFE_RELIC_CUES).length > 0).length;
  if (relicCount > Math.floor(drafts.length * LIFE_RELIC_MAX_SHARE)) issues.push(`${relicCount}/${drafts.length} truyện dùng bí mật qua di vật/lá thư/nhật ký, vượt 1/3.`);
  if (drafts.length >= PRIORITY_CHECK_MIN_STORIES) {
    const priorityIds = new Set<string>(LIFE_CONTENT_GROUPS.filter((g) => g.priority).map((g) => g.id));
    const priorityCount = tags.slice(firstDraft).filter((t) => t.group && priorityIds.has(t.group)).length;
    if (Math.abs(priorityCount / drafts.length - LIFE_PRIORITY_GROUP_SHARE) > PRIORITY_SHARE_TOLERANCE) issues.push(`Nhóm Gia đình/Hôn nhân/Mẹ chồng – nàng dâu chiếm ${priorityCount}/${drafts.length}, lệch xa 50%.`);
  }
  return issues;
}
