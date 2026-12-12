const SCORE_DECIMALS = 10;

/** Chip điểm gọn trên dòng video; không có điểm thì không hiện gì (không in "null"). */
export function ScoreChip({ label, value }: { label: string; value: number | null }) {
  if (value === null) return null;
  return <span className="chip chip-idle !text-sm">{label} <b className="tabular">{Math.round(value)}</b></span>;
}

/** Ô điểm lớn trong tờ duyệt: số to, nhãn nhỏ; thiếu điểm thì ghi "chưa có" để chủ kênh biết là chưa chấm chứ không phải 0. */
export function ScoreTile({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="glass min-w-0 flex-1 rounded-2xl px-4 py-3">
      <p className="text-sm text-muted">{label}</p>
      {value === null ? <p className="text-base text-muted">Chưa có</p> : <p className="tabular text-3xl font-extrabold">{Math.round(value * SCORE_DECIMALS) / SCORE_DECIMALS}</p>}
    </div>
  );
}
