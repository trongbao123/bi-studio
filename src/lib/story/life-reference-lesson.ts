import type { LifeReferenceAnalysis } from "./life-reference";

const CATEGORY_LABELS = {
  hookType: "Móc 30 giây",
  climaxMechanism: "Cơ chế cao trào",
  endingStyle: "Kiểu kết",
  narrativeVoice: "Ngôi kể",
  themeGroup: "Nhóm đề tài",
} as const;
export const LIFE_REFERENCE_MIN_SAMPLE = 10;
const MIN_RULE_SHARE = 0.3;

/** Count each accepted video once per category, including infrequent labels for Studio. */
export function referenceFrequencies(analyses: readonly LifeReferenceAnalysis[]) {
  return (Object.keys(CATEGORY_LABELS) as (keyof typeof CATEGORY_LABELS)[]).flatMap(field => {
    const counts = new Map<string, number>();
    for (const analysis of analyses) {
      const label = analysis[field];
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
      .map(([label, count]) => ({ category: CATEGORY_LABELS[field], label, count }));
  });
}

function median(values: number[]): string {
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  const result = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return result.toLocaleString("vi-VN");
}

/** Missing conflict times are excluded only from the conflict median. */
export function buildLifeReferenceLesson(analyses: readonly LifeReferenceAnalysis[]): string {
  const n = analyses.length;
  if (n < LIFE_REFERENCE_MIN_SAMPLE) return "";
  const conflicts = analyses.flatMap(a => a.mainConflictMinute ?? []);
  const frequencies = referenceFrequencies(analyses);
  const rules = Object.values(CATEGORY_LABELS).flatMap(category => {
    const rows = frequencies.filter(row => row.category === category);
    const uncertain = rows.find(row => /^(khác|uncertain)$/iu.test(row.label));
    if (uncertain && uncertain.count === rows[0].count) return [];
    return rows.filter(row => row !== uncertain && row.count / n >= MIN_RULE_SHARE);
  });
  return [
    `Mẫu n=${n} truyện audio một người kể.`,
    ...rules.map(row => `${row.category}: ${row.label} ${row.count}/${n}.`),
    conflicts.length ? `Trung vị xung đột chính: phút ${median(conflicts)} (n=${conflicts.length}).` : "Chưa xác định được phút xung đột chính.",
    `Trung vị số lần leo thang: ${median(analyses.map(a => a.escalationMinutes.length))}.`,
    `Trung vị tỉ lệ thoại ước lượng: ${median(analyses.map(a => a.dialoguePercent))}%.`,
  ].join("\n");
}
