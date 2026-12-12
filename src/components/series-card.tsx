import { BookOpen, ChevronRight, Radio } from "lucide-react";
import Link from "next/link";
import { assetUrl } from "@/lib/asset-url";
import type { SeriesCard as SeriesCardData } from "@/lib/studio";

const COVER_SIZE = { width: 160, height: 90 };
const PERCENT = 100;
const COVER_ICON_SIZE = 22;
const TAG_ICON_SIZE = 14;
const CHEVRON_SIZE = 20;

/** Thẻ một bộ truyện: bìa, tên, thể loại, thanh tiến độ duyệt và số chương chờ duyệt. */
export function SeriesCardLink({ story }: { story: SeriesCardData }) {
  const progress = story.total ? Math.round((story.approved / story.total) * PERCENT) : 0;
  return (
    <Link href={`/series/${story.id}`} className="glass flex min-h-24 items-center gap-3 rounded-2xl p-3 active:bg-surface-3">
      <div className="grid aspect-video w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-3 text-muted sm:w-32">
        {story.coverVideoId ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa là thumbnail GitHub Release qua redirect
          <img src={assetUrl(story.coverVideoId, "thumbnail.jpg", story.coverVersion)} alt="" {...COVER_SIZE} loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          <BookOpen size={COVER_ICON_SIZE} aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <h3 className="line-clamp-2 break-words text-base font-semibold leading-snug">{story.title}</h3>
        <p className="truncate text-sm text-muted">{story.genre}</p>
        <div className="flex items-center gap-2">
          <div role="meter" aria-label="Chương đã duyệt" aria-valuemin={0} aria-valuemax={story.total} aria-valuenow={story.approved} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[.08]">
            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${progress}%` }} />
          </div>
          <span className="shrink-0 text-sm tabular-nums text-muted">{story.approved}/{story.total}</span>
        </div>
        {(story.pending > 0 || story.autopilot) && (
          <div className="flex flex-wrap gap-1.5">
            {story.pending > 0 && <span className="chip chip-warn !text-sm">{story.pending} chờ duyệt</span>}
            {story.autopilot && <span className="chip chip-ok inline-flex items-center gap-1 !text-sm"><Radio size={TAG_ICON_SIZE} aria-hidden="true" /> Tự viết</span>}
          </div>
        )}
      </div>
      <ChevronRight size={CHEVRON_SIZE} aria-hidden="true" className="shrink-0 text-muted" />
    </Link>
  );
}
