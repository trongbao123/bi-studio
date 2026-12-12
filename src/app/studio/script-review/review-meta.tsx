export function ReviewTime({ date }: { date: Date | null }) {
  if (!date) return <>Chưa rõ thời điểm chấm</>;
  return <time dateTime={date.toISOString()}>{date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time>;
}

export function DisqualifierChip({ label }: { label: string }) {
  return <span className="inline-block chip chip-bad !text-sm">{label}</span>;
}
