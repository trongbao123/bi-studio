import { StatusChip } from "@/components/settings-group";
import { doctorVerdict, shortAxisLabel, type ChapterDoctor } from "@/lib/chapter-doctor";
import { reviewScoreTone } from "@/lib/studio/script-review";

/** Mốc phần trăm đầy thanh điểm trục. */
const AXIS_PERCENT = 100;

/**
 * Điểm Script Doctor gọn: điểm tổng + nhãn đạt/chưa, rồi từng trục một thanh.
 * @param props - Điểm Doctor của chương.
 * @returns Khối điểm Doctor.
 */
export function DoctorPanel({ doctor }: { doctor: ChapterDoctor }) {
  const verdict = doctorVerdict(doctor.score);
  return (
    <section aria-label="Điểm Script Doctor" className="glass space-y-3 rounded-2xl p-4">
      <div className="flex items-center gap-3">
        <p className={`text-4xl font-extrabold tabular-nums ${reviewScoreTone(doctor.score)}`}>{Math.round(doctor.score)}<span className="text-lg font-semibold text-muted">/100</span></p>
        <div className="min-w-0">
          <StatusChip view={verdict} />
          <p className="mt-0.5 text-sm text-muted">Lần chấm gần nhất · Có thể thuộc bản trước</p>
        </div>
      </div>
      {doctor.axes.length > 0 && (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5">
          {doctor.axes.map((axis) => (
            <li key={axis.label} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate text-muted">{shortAxisLabel(axis.label)}</span>
                <span className={`shrink-0 font-semibold tabular-nums ${reviewScoreTone(axis)}`}>{axis.points}/{axis.max}</span>
              </div>
              <div role="meter" aria-label={axis.label} aria-valuemin={0} aria-valuemax={axis.max} aria-valuenow={axis.points} className={`h-1.5 overflow-hidden rounded-full bg-white/[.08] ${reviewScoreTone(axis)}`}>
                <div className="h-full rounded-full bg-current" style={{ width: `${(AXIS_PERCENT * axis.points) / axis.max}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
