import { doctorVerdict, shortAxisLabel, type ChapterDoctor } from "@/lib/chapter-doctor";
import { reviewScoreTone } from "@/lib/studio/script-review";
import { ChapterChip } from "./chapter-chip";

/** Mốc phần trăm đầy thanh điểm trục. */
const AXIS_PERCENT = 100;

/**
 * Điểm Script Doctor gọn: điểm tổng + nhãn đạt/chưa, rồi từng trục một thanh.
 * @param props - Điểm Doctor của chương.
 * @returns Khối điểm Doctor.
 */
export function DoctorPanel({ doctor }: { doctor: ChapterDoctor }) {
  const verdict = doctorVerdict(doctor.score);
  const tone = reviewScoreTone(doctor.score);

  return (
    <section aria-label="Điểm Script Doctor">
      <div className="ch-score">
        <span className={`ch-big ${tone}`}>{Math.round(doctor.score)}<small>/100</small></span>
        <div>
          <ChapterChip tone={verdict.tone} label={verdict.label} />
          <div className="t3" style={{ marginTop: 4 }}>Lần chấm gần nhất, có thể thuộc bản trước</div>
        </div>
      </div>
      {doctor.axes.length > 0 && (
        <ul className="ch-axes">
          {doctor.axes.map((axis) => {
            const axisTone = reviewScoreTone(axis);
            const percent = (AXIS_PERCENT * axis.points) / axis.max;

            return (
              <li key={axis.label} className={`ch-axis ${axisTone}`}>
                <span className="t2" style={{ color: "var(--muted)" }}>{shortAxisLabel(axis.label)}</span>
                <div className="ch-meter" role="meter" aria-label={axis.label} aria-valuemin={0} aria-valuemax={axis.max} aria-valuenow={axis.points}><i style={{ width: `${percent}%` }} /></div>
                <span className="t2 num" style={{ fontWeight: 600 }}>{axis.points}/{axis.max}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * Điểm Doctor từng vòng khi AI còn đang viết, trước khi có bảng trục.
 * @param props - Điểm từng vòng đã chấm.
 * @returns Khối điểm tạm.
 */
export function DoctorRounds({ scores }: { scores: number[] }) {
  const latest = scores.at(-1);
  const rounds = scores.map((score, index) => `Vòng ${index + 1}: ${Math.round(score)}`).join(" · ");

  return (
    <div className="ch-score">
      <span className={`ch-big ${latest === undefined ? "" : reviewScoreTone(latest)}`}>{latest === undefined ? "–" : Math.round(latest)}<small>/100</small></span>
      <div><span className="ch-chip run"><i />Đang chấm từng vòng</span><div className="t3" style={{ marginTop: 4 }}>{rounds || "Bảng trục hiện sau khi viết xong."}</div></div>
    </div>
  );
}

/**
 * Ghi chú khi chương chưa có điểm Doctor.
 * @returns Khối ghi chú.
 */
export function DoctorEmpty() {
  return (
    <div className="ch-empty" style={{ alignItems: "flex-start", textAlign: "left", padding: "var(--ch-s4)" }}>
      <span className="t1" style={{ color: "var(--foreground)" }}>Chưa có điểm Doctor</span>
      <span className="t2">Chương cần có chữ rồi mới chấm. Sau khi viết xong, điểm hiện ở đây.</span>
    </div>
  );
}
