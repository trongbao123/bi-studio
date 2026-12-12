import { and, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ChevronDown, ChevronLeft, ChevronRight, Hourglass } from "lucide-react";
import { Suspense } from "react";
import { saveChapterAction, setApprovedAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { ChapterToolForm } from "@/components/chapter-tool-form";
import { CopyButton } from "@/components/copy-button";
import { StatusBadge } from "@/components/status-badge";
import { StatusChip } from "@/components/settings-group";
import { HistoryDossier } from "@/components/history-dossier";
import { isHistoryStory } from "@/lib/story/history";
import { WriteButton } from "@/components/write-button";
import { manualPromptOf, previousChapters } from "@/lib/story/service";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { doctorVerdict, loadChapterDoctor, shortAxisLabel, type ChapterDoctor } from "@/lib/chapter-doctor";
import { actionsRunsUrl, canRewriteLifeStory, REWRITE_UNAVAILABLE_MESSAGE } from "@/lib/flow/video-tools";
import { parseId } from "@/lib/params";
import { isLifeStory } from "@/lib/story/life";
import { chapterMainVideo, type ChapterMainVideo } from "@/lib/story/series-view";
import { reviewScoreTone } from "@/lib/studio/script-review";
import { architectDryAction, releaseRewriteHoldAction, rescoreChapterAction, rewriteChapterAction } from "./actions";

export const maxDuration = 300;

const ICON_SIZE = 20;
const NAV_ICON_SIZE = 22;
const OUTLINE_ROWS = 6;
const CONTENT_ROWS = 24;

export default function ChapterPage({ params }: PageProps<"/chapters/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <ChapterDetail params={params} />
    </Suspense>
  );
}

/** Lý do tắt nút "Viết lại truyện" (cùng điều kiện với server action); undefined = dùng được. */
function rewriteDisabledReason(video: ChapterMainVideo | null): string | undefined {
  if (!video) return "Chương chưa có video — dùng “AI viết lại” ở đầu trang.";
  const allowed = canRewriteLifeStory({ status: video.status, youtubeVideoId: video.youtubeVideoId, slimRewriting: video.rewriteHeld, pendingAssetCleanup: video.pendingAssetCleanup, rewriteProgress: video.rewriteProgress, life: true });
  return allowed ? undefined : REWRITE_UNAVAILABLE_MESSAGE;
}

async function ChapterDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const id = parseId((await params).id);
  const [c] = await db().select().from(chapters).where(eq(chapters.id, id));
  if (!c) notFound();
  const approved = c.status === "approved";
  // Một vòng song song: truyện, chương kề, video, và (chương chưa duyệt) các chương trước cho prompt thủ công.
  const [[s], neighbours, video, previous, doctor] = await Promise.all([
    db().select().from(series).where(eq(series.id, c.seriesId)),
    db()
      .select({ id: chapters.id, number: chapters.number })
      .from(chapters)
      .where(and(eq(chapters.seriesId, c.seriesId), inArray(chapters.number, [c.number - 1, c.number + 1]))),
    chapterMainVideo(c.id),
    approved ? [] : previousChapters(c),
    loadChapterDoctor(c.id),
  ]);
  const prev = neighbours.find((n) => n.number === c.number - 1);
  const next = neighbours.find((n) => n.number === c.number + 1);
  const actionsUrl = actionsRunsUrl(process.env.GH_REPO);
  const prompt = approved ? null : manualPromptOf(s, previous, c);
  const words = c.content.trim() ? c.content.trim().split(/\s+/).length : 0;
  const paragraphs = c.content.split(/\n+/).filter((line) => line.trim());

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 pb-36 lg:pb-28">
      <header className="space-y-2">
        <Link href={`/series/${s.id}`} className="inline-flex min-h-11 items-center text-base text-muted hover:text-accent-2">
          ← {s.title}
        </Link>
        <h1 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
          Chương {c.number}: {c.title}
        </h1>
        <p className="flex items-center gap-3 text-base text-muted">
          <StatusBadge status={c.status} /> <span className="tabular">{words.toLocaleString("vi-VN")}</span> từ
        </p>
      </header>

      {video?.rewriteHeld && (
        <section aria-label="Đang chờ viết lại" className="space-y-3 rounded-2xl border border-amber-400/35 bg-amber-400/[.06] p-4">
          <p className="flex items-center gap-2 text-lg font-bold text-amber-200"><Hourglass size={ICON_SIZE} aria-hidden="true" /> Đang chờ viết lại — chưa dựng</p>
          <p className="text-base text-muted">Video của chương này bị giữ lại vì truyện đang được viết lại hoặc chưa qua cổng kịch bản. Bỏ khoá nếu bạn muốn dựng ngay bản hiện tại.</p>
          <ActionForm action={releaseRewriteHoldAction.bind(null, c.id)} submitLabel="Bỏ khoá, cho dựng" pendingLabel="Đang bỏ khoá…" variant="secondary" buttonClassName="min-h-12 w-full !text-base sm:w-auto" />
        </section>
      )}

      {doctor && <DoctorPanel doctor={doctor} />}

      {!approved && (
        <div className="grid gap-3 sm:grid-cols-2 [&_button]:min-h-12 [&_button]:w-full [&_button]:!text-base">
          <WriteButton chapterId={c.id} label={c.content ? "AI viết lại" : "AI viết chương"} />
          <CopyButton text={prompt ?? ""} label="Copy prompt (dán vào ChatGPT)" />
        </div>
      )}

      {isHistoryStory(s) && <HistoryDossier chapterId={c.id} dossier={c.dossier} issues={c.factIssues} approved={approved} />}

      {paragraphs.length > 0 ? (
        <article className="reveal glass rounded-2xl px-5 py-6 font-serif text-[17px] leading-[1.9] sm:px-8 sm:text-lg">
          {paragraphs.map((line, i) => (
            <p key={i} className="mb-5 last:mb-0">{line}</p>
          ))}
        </article>
      ) : (
        <p className="glass rounded-2xl p-5 text-base text-muted">Chưa viết. Bấm “AI viết chương” để bắt đầu.</p>
      )}

      {isLifeStory(s) && (
        <details className="group glass rounded-2xl">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
            Công cụ kịch bản
            <ChevronDown size={ICON_SIZE} aria-hidden="true" className="text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-5 border-t border-border p-4">
            <ChapterToolForm
              action={rescoreChapterAction.bind(null, c.id)}
              label="Chấm lại kịch bản" pendingLabel="Đang gửi lệnh…" actionsUrl={actionsUrl}
              hint="Script Doctor chấm lại bản hiện tại, không sửa truyện."
              confirmText="Chấm lại kịch bản của chương này bằng Script Doctor?"
            />
            <ChapterToolForm
              action={architectDryAction.bind(null, c.id)}
              label="Chạy thử Story Architect" pendingLabel="Đang gửi lệnh…" actionsUrl={actionsUrl}
              hint="Xem Architect sẽ chọn hướng nào cho chương; không lưu gì vào truyện."
              confirmText="Chạy thử Story Architect cho chương này? Chỉ xem kết quả, không lưu."
            />
            <ChapterToolForm
              action={rewriteChapterAction.bind(null, c.id)}
              label="Viết lại truyện" pendingLabel="Đang gửi lệnh…" actionsUrl={actionsUrl} destructive
              hint="Cảnh báo: chương tạm trống và ảnh, giọng cũ của video bị xoá để làm lại."
              disabledReason={rewriteDisabledReason(video)}
              confirmText="Viết lại toàn bộ truyện? Ảnh và giọng cũ của video sẽ bị xoá và làm lại. Không hoàn tác được."
            />
          </div>
        </details>
      )}

      {!approved && (
        <details className="group glass rounded-2xl">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
            Chỉnh sửa chương
            <ChevronDown size={ICON_SIZE} aria-hidden="true" className="text-muted transition-transform group-open:rotate-180" />
          </summary>
          {/* key theo updatedAt để form nạp lại nội dung mới sau khi AI viết xong */}
          <ActionForm
            key={c.updatedAt.toISOString()}
            action={saveChapterAction.bind(null, c.id)}
            submitLabel="Lưu chỉnh sửa"
            variant="secondary"
            className="space-y-4 border-t border-border p-4"
            buttonClassName="min-h-12 w-full !text-base sm:w-auto"
          >
            <div>
              <label className="label" htmlFor="title">Tiêu đề</label>
              <input id="title" name="title" className="field min-h-12 !text-base" defaultValue={c.title} />
            </div>
            <div>
              <label className="label" htmlFor="outline">Dàn ý</label>
              <textarea id="outline" name="outline" rows={OUTLINE_ROWS} className="field !text-base" defaultValue={c.outline} />
            </div>
            <div>
              <label className="label" htmlFor="content">Nội dung</label>
              <textarea id="content" name="content" rows={CONTENT_ROWS} className="field font-serif !text-[17px] leading-[1.8]" defaultValue={c.content} placeholder="Chưa viết — bấm “AI viết chương”." />
            </div>
            {c.summary && (
              <p className="rounded-xl bg-white/[.04] p-3 text-base text-muted">
                <span className="font-medium text-foreground">Tóm tắt (AI dùng làm trí nhớ): </span>
                {c.summary}
              </p>
            )}
          </ActionForm>
        </details>
      )}

      <nav className="glass-strong fixed inset-x-3 bottom-[calc(var(--tabbar-h)+0.75rem)] z-10 mx-auto flex max-w-2xl items-center gap-2 rounded-2xl p-2 lg:bottom-4 lg:left-[calc(var(--rail-w)+2.5rem)]" aria-label="Duyệt và chuyển chương">
        {prev ? <Link href={`/chapters/${prev.id}`} aria-label={`Chương ${prev.number}`} className="btn-secondary grid min-h-12 min-w-12 place-items-center"><ChevronLeft size={NAV_ICON_SIZE} /></Link> : <span className="min-w-12" />}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {approved && video && (
            <Link href={`/videos/${video.id}`} className="btn-secondary grid min-h-12 flex-1 place-items-center whitespace-nowrap !text-base">Xem flow</Link>
          )}
          {c.content && (
            <ActionForm
              action={setApprovedAction.bind(null, c.id, !approved)}
              submitLabel={approved ? "Bỏ duyệt" : "Duyệt chương"}
              variant={approved ? "secondary" : "primary"}
              className="min-w-0 flex-1"
              buttonClassName="min-h-12 w-full whitespace-nowrap !px-3 !text-base"
            />
          )}
        </div>
        {next ? <Link href={`/chapters/${next.id}`} aria-label={`Chương ${next.number}`} className="btn-secondary grid min-h-12 min-w-12 place-items-center"><ChevronRight size={NAV_ICON_SIZE} /></Link> : <span className="min-w-12" />}
      </nav>
    </div>
  );
}

const AXIS_PERCENT = 100;

/** Điểm Script Doctor gọn đầu trang: điểm tổng + nhãn đạt/chưa, rồi từng trục một thanh. */
function DoctorPanel({ doctor }: { doctor: ChapterDoctor }) {
  const verdict = doctorVerdict(doctor.score);
  return (
    <section aria-label="Điểm Script Doctor" className="glass space-y-3 rounded-2xl p-4">
      <div className="flex items-center gap-3">
        <p className={`text-4xl font-extrabold tabular-nums ${reviewScoreTone(doctor.score)}`}>{Math.round(doctor.score)}<span className="text-lg font-semibold text-muted">/100</span></p>
        <div className="min-w-0">
          <StatusChip view={verdict} />
          <p className="mt-0.5 text-sm text-muted">Script Doctor chấm</p>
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
