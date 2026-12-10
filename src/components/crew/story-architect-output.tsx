import { lifeArchitectJobOutputSchema, lifeBibleText, lifeStoryBibleSchema } from "@/lib/story/life-bible";
import { clampAxisScore, LIFE_DOCTOR_RUBRIC, lifeDoctorSchema } from "@/lib/story/life-doctor";

/** Phần Script Doctor của `crew_jobs.output` mà Studio hiển thị (job Critic cũ không có các khoá này). */
const doctorSheetSchema = lifeDoctorSchema.pick({ breakdown: true, reasons: true, bibleConflicts: true });

/** Kết quả Story Architect trên Studio: 5 hướng kèm điểm tự chấm (đánh dấu hướng được chọn) và toàn văn hồ sơ truyện. */
export function StoryArchitectOutput({ output }: { output: unknown }) {
  const parsed = lifeArchitectJobOutputSchema.safeParse(output);
  if (!parsed.success) return null;
  const { pickedIndex, directions, bible } = parsed.data;
  const storyBible = lifeStoryBibleSchema.safeParse(bible);
  return (
    <div className="space-y-3 text-sm">
      <ol className="space-y-2">
        {directions.map((direction) => (
          <li key={direction.index} className={direction.index === pickedIndex ? "rounded-lg border border-gold/60 p-2" : "p-2 text-muted"}>
            <p className="text-xs">
              Hướng {direction.index + 1}
              {direction.index === pickedIndex && <strong className="ml-2 text-gold">✓ được chọn</strong>}
              {" · "}
              {Object.entries(direction.scores).map(([axis, value]) => `${axis} ${value}`).join(" · ")}
              {direction.tropeHits.length > 0 && <span className="ml-2 text-red-400">mô-típ cấm: {direction.tropeHits.join(", ")}</span>}
            </p>
            <p className="break-words">{direction.logline}</p>
          </li>
        ))}
      </ol>
      {storyBible.success && (
        <details open>
          <summary className="cursor-pointer font-medium">Hồ sơ truyện (Story Bible)</summary>
          <pre className="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white/5 p-3 font-sans text-sm">
            {lifeBibleText({ ...storyBible.data, sourceKey: "" })}
          </pre>
        </details>
      )}
    </div>
  );
}

/** Bảng điểm Script Doctor: điểm từng trục trên trần, lý do trừ điểm và chỗ lệch hồ sơ. Không phải output Doctor thì không vẽ gì. */
export function DoctorScoreSheet({ output }: { output: unknown }) {
  const parsed = doctorSheetSchema.safeParse(output);
  if (!parsed.success) return null;
  const { breakdown, reasons, bibleConflicts } = parsed.data;
  return (
    <div className="space-y-2 text-sm">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
        {LIFE_DOCTOR_RUBRIC.map((axis) => (
          <li key={axis.id} title={axis.criterion}>
            {axis.id} <strong>{clampAxisScore(breakdown[axis.id], axis.max)}</strong>/{axis.max}
          </li>
        ))}
      </ul>
      {reasons.length > 0 && <ul className="list-disc space-y-1 pl-5">{reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
      {bibleConflicts.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-red-400">{bibleConflicts.map((conflict, index) => <li key={index}>Lệch hồ sơ: {conflict}</li>)}</ul>
      )}
    </div>
  );
}
