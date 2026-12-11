export function ReviewTime({ date }: { date: Date | null }) {
  if (!date) return <>Chưa rõ thời điểm chấm</>;
  return <time dateTime={date.toISOString()}>{date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time>;
}

export function DisqualifierChip({ label }: { label: string }) {
  return <span className="inline-block rounded-full border border-red-400/35 bg-red-400/10 px-2 py-0.5 text-xs font-medium text-red-400">{label}</span>;
}
