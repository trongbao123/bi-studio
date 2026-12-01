import type { Chapter } from "@/db/schema";

const LABEL: Record<Chapter["status"], [string, string]> = {
  outline: ["Dàn ý", "bg-white/10 text-muted"],
  draft: ["Chờ duyệt", "bg-gold/15 text-gold"],
  approved: ["Đã duyệt", "bg-jade/15 text-jade"],
};

export function StatusBadge({ status }: { status: Chapter["status"] }) {
  const [label, tone] = LABEL[status];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{label}</span>;
}
