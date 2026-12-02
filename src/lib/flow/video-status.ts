import type { Video } from "@/db/schema";

export const STATUS_LABEL: Record<Video["status"], [string, string]> = {
  queued: ["Chờ render", "bg-zinc-700/60 text-zinc-200"],
  rendering: ["Đang render…", "bg-sky-900/70 text-sky-300"],
  ready: ["Sẵn sàng đăng", "bg-emerald-900/70 text-emerald-300"],
  failed: ["Lỗi", "bg-red-900/70 text-red-300"],
  published: ["Đã đăng", "bg-zinc-800 text-zinc-400"],
  // Task 12 (§8.4): QC xong nhưng chính sách hybrid/approve bắt chờ chủ kênh bấm duyệt, hoặc QC giữ lại/loại.
  awaiting_approval: ["Chờ duyệt", "bg-amber-900/70 text-amber-300"],
  held: ["Giữ lại", "bg-orange-950/70 text-orange-400"],
};
