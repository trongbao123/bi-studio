import { LIFE_REFERENCE_LESSON_MAX, type LifeReferenceAnalysis } from "./life-reference";

type StructuralLabel = "hookType" | "retentionDevice" | "climaxMechanism" | "endingStyle";

function mostCommonLabel(analyses: readonly LifeReferenceAnalysis[], field: StructuralLabel): string {
  const counts = new Map<string, { label: string; count: number }>();
  for (const analysis of analyses) {
    const label = analysis[field].normalize("NFC").trim();
    const key = label.toLocaleLowerCase("vi");
    const existing = counts.get(key);
    if (existing) existing.count++;
    else counts.set(key, { label, count: 1 });
  }
  const [first] = [...counts.values()].sort((a, b) => b.count - a.count);
  return `${first.label} (${first.count}/${analyses.length})`;
}

/** Counts describe the analyzed sample. A missing conflict timestamp stays out of the timing denominator. */
export function buildLifeReferenceLesson(analyses: readonly LifeReferenceAnalysis[]): string {
  if (!analyses.length) return "";
  const conflictMinutes = analyses.flatMap(({ mainConflictMinute }) => mainConflictMinute === null ? [] : [mainConflictMinute]);
  const early = conflictMinutes.filter(minute => minute <= 5).length;
  const escalationCount = analyses.reduce((total, structure) => total + structure.escalationMinutes.length, 0);
  const dialogue = analyses.reduce((total, structure) => total + structure.dialoguePercent, 0);
  const observations = [
    `Mẫu ${analyses.length} video. Móc 30 giây đầu thường gặp nhất: ${mostCommonLabel(analyses, "hookType")}.`,
    conflictMinutes.length ? `Trong số video xác định được mốc xung đột chính, ${early}/${conflictMinutes.length} để lộ xung đột trong 5 phút đầu.` : "Chưa xác định được mốc xung đột chính.",
    `Trung bình mỗi truyện có ${(escalationCount / analyses.length).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} lần leo thang; thoại chiếm khoảng ${Math.round(dialogue / analyses.length)}%.`,
    `Thủ pháp gợi tò mò thường gặp: ${mostCommonLabel(analyses, "retentionDevice")}.`,
    `Cơ chế cao trào: ${mostCommonLabel(analyses, "climaxMechanism")}. Kiểu kết: ${mostCommonLabel(analyses, "endingStyle")}.`,
    "Dùng các mốc để cân nhắc nhịp kể. Lượt xem không đo được hiệu quả giữ chân của từng thủ pháp.",
  ];
  return observations.join(" ").slice(0, LIFE_REFERENCE_LESSON_MAX);
}
