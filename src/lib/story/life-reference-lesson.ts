import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import type { LifeReferenceAnalysis } from "./life-reference";
import { CLIMAX_LINE_LABEL } from "./life-rotation";

/** Các trường phân tích được đếm tần suất, theo thứ tự trình bày. */
const CATEGORY_FIELDS = ["hookType", "climaxMechanism", "endingStyle", "narrativeVoice", "themeGroup"] as const;

/** Nhãn danh mục theo từng trường phân tích: nhãn cơ chế cao trào là nhãn dòng dàn ý (hằng trong code), các nhãn còn lại lấy từ kho prompt. */
function categoryLabels(): Record<(typeof CATEGORY_FIELDS)[number], string> {
  const [hookType, endingStyle, narrativeVoice, themeGroup] = promptList(LifePromptKey.ReferenceCategories);

  return { hookType, climaxMechanism: CLIMAX_LINE_LABEL, endingStyle, narrativeVoice, themeGroup };
}
export const LIFE_REFERENCE_MIN_SAMPLE = 10;
const MIN_RULE_SHARE = 0.3;

/** Đếm số video theo nhãn của một trường phân tích, nhiều nhất trước, hoà thì theo thứ tự chữ tiếng Việt. */
function countLabels(analyses: readonly LifeReferenceAnalysis[], field: (typeof CATEGORY_FIELDS)[number]): [string, number][] {
  const counts = new Map<string, number>();
  for (const analysis of analyses) {
    const label = analysis[field];
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const byCountThenLabel = (a: [string, number], b: [string, number]): number => b[1] - a[1] || a[0].localeCompare(b[0], "vi");

  return [...counts].sort(byCountThenLabel);
}

/** Count each accepted video once per category, including infrequent labels for Studio. */
export function referenceFrequencies(analyses: readonly LifeReferenceAnalysis[]) {
  const labelsOf = categoryLabels();
  const rowsOf = (field: (typeof CATEGORY_FIELDS)[number]) => countLabels(analyses, field).map(([label, count]) => ({ category: labelsOf[field], label, count }));

  return CATEGORY_FIELDS.flatMap(rowsOf);
}

function median(values: number[]): string {
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  const result = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return result.toLocaleString("vi-VN");
}

/** Một dòng tần suất của bản học: danh mục, nhãn và số video. */
type ReferenceRuleRow = {
  /** Nhãn danh mục. */
  category: string;
  /** Nhãn giá trị. */
  label: string;
  /** Số video mang nhãn này. */
  count: number;
};

/** Missing conflict times are excluded only from the conflict median. */
export function buildLifeReferenceLesson(analyses: readonly LifeReferenceAnalysis[]): string {
  const n = analyses.length;
  if (n < LIFE_REFERENCE_MIN_SAMPLE) return "";
  const conflicts = analyses.flatMap(a => a.mainConflictMinute ?? []);
  const frequencies = referenceFrequencies(analyses);
  const rulesOf = (category: string) => {
    const rows = frequencies.filter(row => row.category === category);
    const uncertain = rows.find(row => /^(khác|uncertain)$/iu.test(row.label));
    if (uncertain && uncertain.count === rows[0].count) return [];

    return rows.filter(row => row !== uncertain && row.count / n >= MIN_RULE_SHARE);
  };
  const rules = Object.values(categoryLabels()).flatMap(rulesOf);
  const nText = String(n);
  const ruleLineOf = (row: ReferenceRuleRow): string => {
    const vars = { category: row.category, label: row.label, count: String(row.count), n: nText };

    return promptText(LifePromptKey.ReferenceLessonRule, vars);
  };
  const ruleLines = rules.map(ruleLineOf);
  const conflictLine = conflicts.length
    ? promptText(LifePromptKey.ReferenceLessonConflict, { median: median(conflicts), n: String(conflicts.length) })
    : promptText(LifePromptKey.ReferenceLessonNoConflict);
  const escalationCounts = analyses.map(a => a.escalationMinutes.length);
  const dialoguePercents = analyses.map(a => a.dialoguePercent);
  const escalationMedian = median(escalationCounts);
  const dialogueMedian = median(dialoguePercents);
  const lines = [
    promptText(LifePromptKey.ReferenceLessonSample, { n: nText }),
    ...ruleLines,
    conflictLine,
    promptText(LifePromptKey.ReferenceLessonEscalation, { median: escalationMedian }),
    promptText(LifePromptKey.ReferenceLessonDialogue, { median: dialogueMedian }),
  ];

  return lines.join("\n");
}
