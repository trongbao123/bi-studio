import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { planChaptersAction, updateSeriesAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { WriteButton } from "@/components/write-button";
import { db } from "@/db";
import { chapters, series, videos, type Video } from "@/db/schema";
import { parseId } from "@/lib/params";
import { HISTORY_GENRE } from "@/lib/story/history";
import { listChapterRows } from "@/lib/story/service";

export const maxDuration = 300;

/** Một bộ truyện: tab Chương (tiến độ tới tận video) và tab Cài đặt (story bible). */
export default function SeriesPage({ params, searchParams }: PageProps<"/series/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <SeriesDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type VideoState = { id: number; status: Video["status"]; uploadStatus: Video["uploadStatus"] };

/** Bước hiện tại của một chương, từ dàn ý tới video — một nhãn + một nút đúng việc cần làm. */
function chapterStep(chapter: { id: number; status: string }, video: VideoState | undefined) {
  if (video?.status === "failed" || video?.uploadStatus === "failed") return { label: "Video lỗi", tone: "bg-red-500/15 text-red-300", href: `/videos/${video.id}`, cta: "Xem lỗi" };
  if (video?.status === "published") return { label: "Đã đăng", tone: "bg-emerald-500/10 text-emerald-300", href: `/videos/${video.id}`, cta: "Xem" };
  if (video?.status === "rendering") return { label: "Đang dựng", tone: "bg-cyan-500/15 text-cyan-300", href: `/videos/${video.id}`, cta: "Xem" };
  if (video?.status === "awaiting_approval" || video?.status === "held") return { label: "Chờ duyệt video", tone: "bg-amber-500/15 text-amber-300", href: "/videos?loc=review", cta: "Duyệt" };
  if (video?.status === "ready") return { label: "Chờ đăng", tone: "bg-amber-500/15 text-amber-300", href: `/videos/${video.id}`, cta: "Xem" };
  if (video) return { label: "Chờ dựng", tone: "bg-white/5 text-zinc-300", href: `/videos/${video.id}`, cta: "Xem" };
  if (chapter.status === "draft") return { label: "Chờ duyệt chương", tone: "bg-amber-500/15 text-amber-300", href: `/chapters/${chapter.id}`, cta: "Duyệt" };
  if (chapter.status === "approved") return { label: "Đã duyệt", tone: "bg-white/5 text-zinc-300", href: `/chapters/${chapter.id}`, cta: "Mở" };
  return { label: "Dàn ý", tone: "bg-white/5 text-muted", href: null, cta: null };
}

async function SeriesDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: PageProps<"/series/[id]">["searchParams"] }) {
  await connection();
  const [{ id: rawId }, { tab }] = await Promise.all([params, searchParams]);
  const id = parseId(rawId);
  const [[s], list, videoRows] = await Promise.all([
    db().select().from(series).where(eq(series.id, id)),
    listChapterRows(id),
    db().select({ chapterId: videos.chapterId, id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(eq(chapters.seriesId, id)).orderBy(asc(videos.id)),
  ]);
  if (!s) notFound();
  // Chương có nhiều bản (dựng lại) → lấy bản mới nhất.
  const videoByChapter = new Map<number, VideoState>(videoRows.map(({ chapterId, ...v }) => [chapterId, v]));
  const steps = list.map((c) => ({ chapter: c, step: chapterStep(c, videoByChapter.get(c.id)) }));
  const count = (label: string) => steps.filter((x) => x.step.label === label).length;
  const settings = tab === "settings";
  const tabs = [{ label: `Chương (${list.length})`, href: `/series/${id}`, on: !settings }, { label: "Cài đặt bộ truyện", href: `/series/${id}?tab=settings`, on: settings }];

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{s.title}</h1>
          <p className="text-sm text-muted">
            {s.genre} · {s.autopilot ? `tự chạy ${s.chaptersPerDay} chương/ngày` : "tự chạy đang tắt"} · {count("Đã đăng")} đã đăng · {count("Video lỗi")} lỗi · {count("Dàn ý")} còn dàn ý
          </p>
        </div>
        {s.genre === HISTORY_GENRE && <Link className="btn-secondary !px-3 !py-1.5 text-sm" href={`/lich-su?series=${id}`}>Kho đề tài lịch sử</Link>}
      </header>
      <nav aria-label="Mục bộ truyện" className="flex gap-1 border-b border-border">
        {tabs.map((t) => <Link key={t.href} href={t.href} aria-current={t.on ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-zinc-400 hover:text-zinc-100 aria-[current=page]:border-indigo-300 aria-[current=page]:text-white">{t.label}</Link>)}
      </nav>

      {!settings && (
        <section className="space-y-3">
          <div className="flex justify-end">
            <ActionForm action={planChaptersAction.bind(null, id)} submitLabel="Lên dàn ý tiếp" pendingLabel="AI đang lên dàn ý…" className="flex items-center gap-2">
              <input name="count" type="number" min={1} max={30} defaultValue={10} className="field !h-9 w-20" aria-label="Số chương" />
            </ActionForm>
          </div>
          {list.length === 0 ? (
            <p className="card text-muted">Chưa có chương. Bấm “Lên dàn ý tiếp” để AI lên dàn ý 10 chương đầu.</p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-white/10 bg-black/25">
              {steps.map(({ chapter: c, step }) => (
                <li key={c.id} className="flex h-12 items-center gap-3 px-4 text-sm">
                  <span className="w-8 shrink-0 tabular-nums text-muted">#{c.number}</span>
                  <Link href={`/chapters/${c.id}`} title={c.title} className="min-w-0 flex-1 truncate font-medium hover:text-accent-2">{c.title}</Link>
                  <span className={`w-32 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-medium ${step.tone}`}>{step.label}</span>
                  <span className="flex w-20 shrink-0 justify-end">
                    {c.status === "outline" && !videoByChapter.has(c.id)
                      ? <WriteButton chapterId={c.id} label="Viết" />
                      : step.href && <Link href={step.href} className="btn-secondary !px-2.5 !py-1 text-xs">{step.cta}</Link>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {settings && (
        <ActionForm action={updateSeriesAction.bind(null, id)} submitLabel="Lưu" className="card space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <div>
              <label className="label" htmlFor="title">Tên truyện</label>
              <input id="title" name="title" className="field" defaultValue={s.title} />
            </div>
            <div>
              <label className="label" htmlFor="targetWords">Từ / chương</label>
              <input id="targetWords" name="targetWords" type="number" className="field" defaultValue={s.targetWords} />
            </div>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="autopilot" defaultChecked={s.autopilot} /> Tự chạy: mỗi ngày tự viết chương mới</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="autoApprove" defaultChecked={s.autoApprove} /> Tự duyệt + dựng (không cần đọc)</label>
            <label className="flex items-center gap-2">Tối đa
              <input name="chaptersPerDay" type="number" min={1} max={10} defaultValue={s.chaptersPerDay} className="field w-16" /> chương/ngày</label>
          </div>
          <Field name="premise" label="Cốt truyện" rows={3} value={s.premise} />
          <Field name="style" label="Giọng văn" rows={2} value={s.style} />
          <Field name="bible" label="Bối cảnh, nhân vật, luật kênh" rows={10} value={s.bible} />
        </ActionForm>
      )}
    </div>
  );
}

function Field({ name, label, rows, value }: { name: string; label: string; rows: number; value: string }) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <textarea id={name} name={name} rows={rows} className="field" defaultValue={value} />
    </div>
  );
}
