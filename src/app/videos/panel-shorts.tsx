import { Smartphone } from "lucide-react";
import type { CompanionShorts } from "@/lib/studio";

type ShortStatus = CompanionShorts["status"] | CompanionShorts["clips"][number]["status"] | "preparing";

const SHORT_STATUS: Record<ShortStatus, { label: string; tone: string }> = {
  queued: { label: "Chờ làm", tone: "text-muted" },
  preparing: { label: "Đang cắt", tone: "text-[var(--ui-run)]" },
  uploading: { label: "Đang tải lên", tone: "text-[var(--ui-run)]" },
  published: { label: "Đã lên", tone: "text-emerald-300" },
  held: { label: "Giữ lại", tone: "text-amber-300" },
  reconcile: { label: "Đang đối soát", tone: "text-amber-300" },
};

const VN_TIME: Intl.DateTimeFormatOptions = { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };

/**
 * Khối Short đi kèm trong panel video: trạng thái cả lô + từng clip (tiêu đề, link YouTube, giờ đăng, lỗi).
 * `legacyShortId`: Short kiểu cũ (một Short/video, cột youtubeShortId) — hiện khi video không có lô Short mới.
 */
export function PanelShorts({ shorts, legacyShortId }: { shorts: CompanionShorts | null; legacyShortId: string | null }) {
  if (!shorts && !legacyShortId) {
    return <section className="text-sm text-muted lg:text-xs"><Heading /> Chưa có Short. Short được cắt tự động sau khi bản dài lên YouTube.</section>;
  }
  if (!shorts) {
    return (
      <section className="space-y-1 text-sm lg:text-xs"><Heading />
        <a href={`https://youtube.com/shorts/${legacyShortId}`} target="_blank" rel="noreferrer" className="text-accent-2 hover:underline">youtube.com/shorts/{legacyShortId}</a>
      </section>
    );
  }
  const batch = SHORT_STATUS[shorts.status];
  return (
    <section className="space-y-2 text-sm lg:text-xs">
      <p className="flex items-center gap-2"><Heading /><span className={batch.tone}>{batch.label}</span>
        {shorts.clips.length > 0 && <span className="text-muted">· {shorts.clips.filter((c) => c.status === "published").length}/{shorts.clips.length} clip đã lên</span>}
      </p>
      {shorts.error && !shorts.clips.length && <p className="line-clamp-2 text-amber-200" title={shorts.error}>{shorts.error}</p>}
      {shorts.clips.length > 0 && (
        <ol className="space-y-1.5">
          {shorts.clips.map((clip, index) => {
            const tone = SHORT_STATUS[clip.status];
            return (
              <li key={`${clip.start}-${index}`} className="rounded-md border border-border px-2.5 py-1.5">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium" title={clip.title}>{clip.title}</span>
                  <span className={`shrink-0 ${tone.tone}`}>{tone.label}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-muted">
                  <span className="tabular-nums">{Math.round(clip.end - clip.start)}s · từ {Math.floor(clip.start / 60)}:{String(Math.floor(clip.start % 60)).padStart(2, "0")}</span>
                  {clip.publishAt && <span>{new Date(clip.publishAt).toLocaleString("vi-VN", VN_TIME)}</span>}
                  {clip.youtubeId && <a href={`https://youtube.com/shorts/${clip.youtubeId}`} target="_blank" rel="noreferrer" className="text-accent-2 hover:underline">Mở Short ↗</a>}
                  {clip.commentedAt && <span className="text-emerald-300">đã bình luận link</span>}
                </div>
                {clip.error && clip.status !== "published" && <p className="mt-0.5 line-clamp-2 text-amber-200" title={clip.error}>{clip.error}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Heading() {
  return <span className="inline-flex items-center gap-1 font-semibold text-foreground"><Smartphone className="size-3.5" aria-hidden="true" /> Short</span>;
}
