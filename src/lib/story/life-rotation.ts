// Luân phiên cơ chế cao trào và nhóm nội dung giữa các truyện chuyện đời: đọc hai dòng thẻ trong dàn ý các truyện gần nhất,
// dựng khối "đã dùng gần đây" cho prompt dàn ý và kiểm tra một lứa dàn ý mới. Toàn hàm thuần.
import { bannedPhraseHits } from "./life-anti-template";
import { lifeMotifLabels, lifeOutlineMotifHits } from "./life-motif";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import {
  lifeClimaxMechanisms,
  lifeConflictFields,
  lifeContentGroups,
  LIFE_PRIORITY_GROUP_SHARE,
  lifeRelicCues,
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
    climax: matchTag(lineValue(outline, CLIMAX_LINE_LABEL), lifeClimaxMechanisms()),
    group: matchTag(lineValue(outline, GROUP_LINE_LABEL), lifeContentGroups()),
  };
}

const labelOf = (items: readonly Tagged[], id: string | null) => items.find((item) => item.id === id)?.label ?? null;
const distinctLabels = (items: readonly Tagged[], ids: readonly (string | null)[]) => [...new Set(ids.filter((id): id is string => id !== null))].map((id) => labelOf(items, id));

/** Khối LUÂN PHIÊN cho prompt dàn ý: cơ chế/nhóm của truyện liền trước (cấm lặp) và những gì đã dùng gần đây, đọc từ dàn ý (cũ → mới). */
export function lifeRotationBlock(previousOutlines: readonly string[]): string {
  const recent = previousOutlines.slice(-LIFE_ROTATION_WINDOW).map(parseLifeOutlineTags);
  const last = recent.at(-1);
  const climaxItems = lifeClimaxMechanisms();
  const groupItems = lifeContentGroups();
  const lines = [promptText(LifePromptKey.RotationHeader)];
  const lastClimax = labelOf(climaxItems, last?.climax ?? null);
  const lastGroup = labelOf(groupItems, last?.group ?? null);

  if (lastClimax) lines.push(promptText(LifePromptKey.RotationLastClimax, { lastClimax }));
  if (lastGroup) lines.push(promptText(LifePromptKey.RotationLastGroup, { lastGroup }));

  const recentClimax = recent.map((t) => t.climax);
  const recentGroups = recent.map((t) => t.group);
  const usedClimax = distinctLabels(climaxItems, recentClimax).join("; ");
  const usedGroups = distinctLabels(groupItems, recentGroups).join("; ");

  if (usedClimax) lines.push(promptText(LifePromptKey.RotationUsedClimax, { usedClimax }));
  if (usedGroups) lines.push(promptText(LifePromptKey.RotationUsedGroups, { usedGroups }));
  lines.push(`- ${promptText(LifePromptKey.RotationPairRule)}`);

  return lines.join("\n");
}

/** Một dàn ý nháp của lứa mới. */
export type LifeOutlineDraft = { title: string; outline: string };

/** Các đầu dòng bắt buộc có trong dàn ý (7 điều về người gây xung đột, cơ chế cao trào, nhóm nội dung). */
function checkedLineLabels(): string[] {
  return [...lifeConflictFields().map((f) => f.label), CLIMAX_LINE_LABEL, GROUP_LINE_LABEL];
}

/**
 * Lỗi của một lứa dàn ý: thiếu dòng 7 trường người gây xung đột / cơ chế cao trào / nhóm nội dung, hai truyện liền nhau (kể cả truyện
 * liền trước của series) trùng cơ chế hoặc nhóm, dính mô-típ lặp quá tay, quá 1/3 truyện dùng bí mật di vật, nhóm ưu tiên lệch quá xa 50%. Rỗng = hợp lệ.
 */
export function lifeOutlineDirectionIssues(drafts: readonly LifeOutlineDraft[], previousOutlines: readonly string[]): string[] {
  const issues: string[] = [];
  for (const draft of drafts) {
    const missing = checkedLineLabels().filter((label) => !lineValue(draft.outline, label));
    const missingText = missing.join(", ");
    if (missing.length) issues.push(promptText(LifePromptKey.RotationIssueMissing, { title: draft.title, missing: missingText }));
  }
  const tags = [...previousOutlines.slice(-1).map(parseLifeOutlineTags), ...drafts.map((d) => parseLifeOutlineTags(d.outline))];
  const firstDraft = tags.length - drafts.length;
  for (let i = Math.max(firstDraft, 1); i < tags.length; i++) {
    const title = drafts[i - firstDraft].title;
    if (tags[i].climax && tags[i].climax === tags[i - 1].climax) issues.push(promptText(LifePromptKey.RotationIssueSameClimax, { title }));
    if (tags[i].group && tags[i].group === tags[i - 1].group) issues.push(promptText(LifePromptKey.RotationIssueSameGroup, { title }));
  }
  for (const { draft, motifs } of lifeOutlineMotifHits(drafts, previousOutlines)) {
    const labels = lifeMotifLabels(motifs).join("; ");
    issues.push(promptText(LifePromptKey.RotationIssueMotif, { title: draft.title, labels }));
  }
  const relicCues = lifeRelicCues();
  const relicCount = drafts.filter((d) => bannedPhraseHits(d.outline, relicCues).length > 0).length;
  const relicLimit = Math.floor(drafts.length * LIFE_RELIC_MAX_SHARE);
  const total = String(drafts.length);
  if (relicCount > relicLimit) issues.push(promptText(LifePromptKey.RotationIssueRelic, { relicCount: String(relicCount), total }));
  if (drafts.length >= PRIORITY_CHECK_MIN_STORIES) {
    const priorityGroups = lifeContentGroups().filter((g) => g.priority);
    const priorityIdList = priorityGroups.map((g) => g.id);
    const priorityIds = new Set<string>(priorityIdList);
    const draftTags = tags.slice(firstDraft);
    const priorityTags = draftTags.filter((t) => t.group && priorityIds.has(t.group));
    const priorityCount = priorityTags.length;
    const ratio = priorityCount / drafts.length;
    const deviation = Math.abs(ratio - LIFE_PRIORITY_GROUP_SHARE);
    if (deviation > PRIORITY_SHARE_TOLERANCE) issues.push(promptText(LifePromptKey.RotationIssuePriority, { priorityCount: String(priorityCount), total }));
  }
  return issues;
}
