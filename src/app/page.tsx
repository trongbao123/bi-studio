import { desc, eq } from "drizzle-orm";
import { LiveRefresh } from "@/components/live-refresh";
import { ArrowRight, CheckCircle2, Clapperboard, Gauge, Plus, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BrandIcon, brandOfModel } from "@/components/brand-icons";
import { CountUp } from "@/components/count-up";
import { PageHeader } from "@/components/page-header";
import { PipelineLane } from "@/components/pipeline-lane";
import { Bone } from "@/components/skeletons";
import { SeriesCover, videoTitle, VideoTile } from "@/components/studio-cards";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { quotaDay } from "@/lib/ai/usage";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { cachedSeriesCards } from "@/lib/cached";
import { channelOptions, viewChannel } from "@/lib/channel-filter";
import { readMonetizationSnapshot, type ChannelMonetization } from "@/lib/monetization-snapshot";
import { counters, todo, videoCards } from "@/lib/studio";
import { pickBestVideo, pickWorstVideo } from "@/lib/video-highlights";
import { shortReason } from "@/app/videos/video-error";
import { videoHubHref } from "@/lib/video-review";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <Suspense fallback={<HeroSkeleton />}>
        <Hero />
      </Suspense>

      <Suspense fallback={null}>
        <Todo />
      </Suspense>

      <Suspense fallback={null}>
        <Highlights />
      </Suspense>

      <Suspense fallback={null}>
        <Monetization />
      </Suspense>

      <section className="space-y-3">
        <SectionTitle title="Truyện của kênh" href="/series" action="Xem tất cả" />
        <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
          <Covers />
        </Suspense>
      </section>

      <section className="space-y-3">
        <SectionTitle title="Video gần đây" href="/videos" action="Xem tất cả video" />
        <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
          <RecentVideos />
        </Suspense>
      </section>

      <Suspense fallback={null}>
        <UsageToday />
      </Suspense>
    </div>
  );
}

function SectionTitle({ title, href, action }: { title: string; href: string; action: string }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <Link href={href} className="flex items-center gap-1 text-sm text-muted transition-colors hover:text-foreground">
        {action} <ArrowRight size={14} />
      </Link>
    </div>
  );
}

function HeroSkeleton() {
  return (
    <div className="space-y-6" aria-busy>
      <Bone className="h-16 w-80 max-w-full" />
      <Bone className="h-36 w-full rounded-3xl" />
    </div>
  );
}

/** Đầu trang: chữ lớn + số liệu chính (đếm lên) + đường ống 5 trạm. Một truy vấn đếm duy nhất. */
async function Hero() {
  await connection();
  const c = await counters(await viewChannel());
  const items = [
    { n: c.drafts, label: "chương chờ duyệt", tone: "text-gold", href: "/series" },
    { n: c.review, label: "video chờ duyệt", tone: "text-gold", href: "/videos?loc=review" },
    { n: c.rendering, label: "video đang làm", tone: "text-accent-2", href: "/videos?loc=running" },
    { n: c.ready, label: "chờ đăng", tone: "text-foreground", href: "/videos?loc=ready" },
    { n: c.scheduled, label: "đã lên lịch", tone: "text-jade", href: "/videos?loc=published" },
    { n: c.published, label: "đã đăng", tone: "text-foreground", href: "/videos?loc=published" },
  ];
  return (
    <div className="space-y-5">
      <PageHeader
        compact
        title="Tổng quan"
        description={c.rendering > 0 ? `${c.rendering} video đang được dựng — xử lý việc cần làm bên dưới.` : "Viết ý tưởng, duyệt chương, video tự dựng và đăng."}
        actions={<>
          <Link href="/series/new" className="btn-primary flex items-center gap-2 !px-4 !py-2 !text-sm">
            <Plus size={16} strokeWidth={2.4} /> Truyện mới
          </Link>
          <Link href="/videos" className="btn-secondary flex items-center gap-2 !px-4 !py-2 !text-sm">
            <Clapperboard size={16} /> Xem video
          </Link>
        </>}
      />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((it, idx) => (
          <li key={it.label} className="reveal" style={{ "--i": idx + 1 } as React.CSSProperties}>
            <Link href={it.href} className="lift glass block rounded-xl p-3">
              <b className={`display block text-3xl sm:text-4xl ${it.tone === "text-foreground" ? "" : ""}`}>
                <CountUp value={it.n} className={it.tone === "text-foreground" ? "" : it.tone} />
              </b>
              <span className="mt-1 block text-sm text-muted">{it.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <PipelineLane counts={c} />
    </div>
  );
}

/** Việc cần người dùng: mỗi việc là một thẻ với MỘT nút chính. Không có việc thì báo "ổn" + gợi ý bước tiếp. */
async function Todo() {
  await connection();
  const { drafts, review, broken } = await todo(await viewChannel());
  const total = drafts.length + review.length + broken.length;
  if (!total)
    return (
      <section className="glass reveal flex flex-wrap items-center justify-between gap-4 rounded-xl p-4" aria-label="Việc cần làm">
        <div className="flex items-center gap-4">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300">
            <CheckCircle2 size={24} />
          </span>
          <div>
            <h2 className="text-lg font-bold">Không có việc nào cần bạn xử lý</h2>
            <p className="text-sm text-muted">Mọi chương đã duyệt, không video nào chờ duyệt hay lỗi.</p>
          </div>
        </div>
        <Link href="/series" className="btn-secondary">
          Viết chương tiếp theo
        </Link>
      </section>
    );
  return (
    <section className="space-y-2" aria-label="Việc cần làm">
      <div className="flex items-center gap-3">
        <h2 className="text-base font-semibold">Việc cần làm</h2>
        <span className="chip chip-warn">{total}</span>
        <span className="ml-auto flex gap-4 text-xs text-gold">
          {review.length > 0 && <Link href="/videos?loc=review" className="py-2 hover:underline">Video chờ duyệt →</Link>}
          {broken.length > 0 && <Link href="/videos?loc=failed" className="py-2 hover:underline">Tất cả video lỗi →</Link>}
        </span>
      </div>
      <ul className="divide-y divide-border rounded-xl border border-white/10 bg-black/25">
        {drafts.map((d) => (
          <TodoRow key={`d${d.id}`} tone="warn" label="Chờ duyệt" title={d.title} meta={`${d.seriesTitle} · chương ${d.number}`} hint="Chương mới viết xong" href={`/chapters/${d.id}`} cta="Duyệt chương" />
        ))}
        {review.map((r) => (
          <TodoRow key={`r${r.id}`} tone="warn" label="Chờ duyệt" title={r.chapterTitle} meta={`${r.seriesTitle} · chương ${r.chapterNo} · #${r.id}`} hint={reviewVideoHint(r)} href={videoHubHref(r.status, r.id)} cta="Xem & duyệt" />
        ))}
        {broken.map((b) => (
          <TodoRow key={`b${b.id}`} tone="bad" label={b.status === "failed" ? "Lỗi dựng" : "Lỗi đăng"} title={b.chapterTitle} meta={`${b.seriesTitle} · chương ${b.chapterNo} · #${b.id}`} hint={brokenVideoHint(b)} href={videoHubHref(b.status, b.id)} cta="Xem lỗi" />
        ))}
      </ul>
    </section>
  );
}

/** Cỡ mũi tên trên nút của dòng việc. */
const TODO_ARROW_SIZE = 13;
const TODO_TONE = { warn: "bg-amber-500/15 text-amber-300", bad: "bg-red-500/15 text-red-300" } as const;

/** Một việc = một dòng: nhãn trạng thái · tên · lý do ngắn · một nút. */
function TodoRow({ tone, label, title, meta, hint, href, cta }: { tone: keyof typeof TODO_TONE; label: string; title: string; meta: string; hint: string; href: string; cta: string }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
      <span className={`w-24 shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-center text-xs font-medium ${TODO_TONE[tone]}`}>{label}</span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate font-medium" title={title}>{title}</p>
        <p className="truncate text-xs text-muted" title={`${meta} — ${hint}`}>{meta} · <span className={tone === "bad" ? "text-red-300/90" : ""}>{hint}</span></p>
      </div>
      <Link href={href} className="btn-secondary inline-flex shrink-0 items-center gap-1 !px-2.5 !py-1 text-xs max-lg:!min-h-11">{cta} <ArrowRight size={TODO_ARROW_SIZE} aria-hidden="true" /></Link>
    </li>
  );
}

/** Lý do ngắn vì sao video đang chờ chủ kênh — video `failed` mang lỗi "QC: approval" đọc nhãn phân loại, không in lỗi thô. */
function reviewVideoHint(video: { status: string; error: string | null }): string {
  if (video.status === "failed" && video.error) return shortReason(video.error);
  return video.status === "held" ? "QC giữ lại — xem lý do rồi quyết định" : "Xem bản xuất rồi duyệt đăng";
}

/** Nhãn phân loại tiếng Việt (bộ dùng chung với tab Kẹt/Lỗi của `/videos`) — không in nguyên chuỗi lỗi kỹ thuật gốc. */
function brokenVideoHint(video: { status: string; error: string | null; uploadError: string | null }): string {
  const raw = video.status === "failed" ? video.error : video.uploadError;
  return raw ? shortReason(raw) : "Mở video để xem chi tiết.";
}


const HIGHLIGHTS_SAMPLE_SIZE = 30;
/** Cỡ icon tiêu đề mục (Video đáng chú ý / Tiến độ kiếm tiền). */
const SECTION_ICON_SIZE = 20;

/**
 * Video đang kéo kênh lên (nhiều view nhất) và video yếu nhất trong các tập đã đăng gần đây —
 * trả lời thẳng "video nào kéo/giết kênh" mà không gọi thêm API ngoài (chỉ dùng số liệu đã đồng bộ sẵn).
 * Quy tắc chọn (loại Short, "yếu nhất" bỏ qua video mới đăng) dùng CHUNG với `/studio/analytics` —
 * xem `src/lib/video-highlights.ts`.
 */
async function Highlights() {
  await connection();
  const [list, stats] = await Promise.all([
    videoCards({ statuses: ["published"], limit: HIGHLIGHTS_SAMPLE_SIZE, channel: await viewChannel() }),
    readStatsSnapshot(),
  ]);
  const now = new Date().getTime();
  const measured = list.flatMap((v) => {
    if (!v.youtubeVideoId) return [];
    const views = stats.videos[v.youtubeVideoId]?.views;
    return views != null ? [{ v, views, isShort: Boolean(v.shortClip), publishAt: v.publishAt }] : [];
  });
  if (measured.length < 2) return null;
  const best = pickBestVideo(measured);
  const worst = pickWorstVideo(measured, now);
  if (!best || !worst || best.v.id === worst.v.id) return null;
  return (
    <section className="space-y-4" aria-label="Video đáng chú ý">
      <h2 className="text-base font-semibold">Video đáng chú ý</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <HighlightCard tone="up" label="Kéo kênh lên nhiều nhất" title={videoTitle(best.v)} views={best.views} href={`/videos/${best.v.id}`} />
        <HighlightCard tone="down" label="Yếu nhất — nên xem lại" title={videoTitle(worst.v)} views={worst.views} href={`/videos/${worst.v.id}`} />
      </div>
      <p className="text-xs text-muted">So video dài trong {measured.length} tập đã đăng gần nhất có số liệu (bỏ qua video mới đăng dưới 3 ngày). Muốn biết vì sao (CTR, giữ chân) → mở <Link href="/studio/analytics" className="text-accent-2 hover:underline">Phân tích</Link>.</p>
    </section>
  );
}

function HighlightCard({ tone, label, title, views, href }: { tone: "up" | "down"; label: string; title: string; views: number; href: string }) {
  const Icon = tone === "up" ? TrendingUp : TrendingDown;
  const edge = tone === "up" ? "border-jade/30 hover:border-jade/55" : "border-rose-400/30 hover:border-rose-400/55";
  const badge = tone === "up" ? "bg-jade/15 text-jade" : "bg-rose-500/20 text-rose-300";
  return (
    <Link href={href} className={`lift glass flex items-center gap-4 rounded-xl p-4 ${edge}`}>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${badge}`}><Icon size={SECTION_ICON_SIZE} aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{label}</p>
        <h3 className="truncate text-sm font-semibold leading-snug">{title}</h3>
        <p className={`tabular mt-0.5 text-lg font-bold ${tone === "up" ? "text-jade" : "text-rose-300"}`}>{views.toLocaleString("vi-VN")} lượt xem</p>
      </div>
    </Link>
  );
}

/**
 * Tiến độ giờ xem 12 tháng tới mốc kiếm tiền của từng kênh — ĐỌC SNAPSHOT đã tính sẵn trong cron
 * `/api/cron/daily` (xem `monetization-snapshot.ts`), không gọi Analytics lúc mở trang: "use cache" mặc
 * định là in-memory, trên Vercel serverless KHÔNG giữ qua request nên không phù hợp cho dữ liệu cần sống
 * nhiều giờ. Thiếu quyền/lỗi → hiện trạng thái tiếng Việt gọn + link kết nối lại.
 */
async function Monetization() {
  await connection();
  const [channels, snapshot] = await Promise.all([channelOptions(["lich-su", "chuyen-doi"]), readMonetizationSnapshot()]);
  if (!channels.length) return null;
  return (
    <section id="monetization" className="scroll-mt-24 space-y-4" aria-label="Tiến độ kiếm tiền">
      <h2 className="flex items-center gap-2 text-base font-semibold"><Gauge size={SECTION_ICON_SIZE} aria-hidden="true" className="text-gold" /> Tiến độ kiếm tiền</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {channels.map(({ key, name }) => <MonetizationCard key={key} channel={key} name={name} result={snapshot.channels[key]} />)}
      </div>
      {snapshot.at && <p className="text-xs text-muted">Cập nhật lúc {new Date(snapshot.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} (đồng bộ 1 lần/ngày).</p>}
    </section>
  );
}

function MonetizationCard({ channel, name, result }: { channel: string; name: string; result: ChannelMonetization | undefined }) {
  if (!result?.progress) {
    return (
      <div className="glass space-y-2 rounded-xl p-4">
        <p className="text-sm font-semibold">{name}</p>
        <p className="text-sm text-muted">{result?.error ?? "Chưa có số liệu — chờ lượt đồng bộ đầu tiên."}</p>
        {result?.reconnect && <a href={`/api/youtube/connect?channel=${encodeURIComponent(channel)}`} className="text-sm text-accent-2 hover:underline">Kết nối lại YouTube</a>}
      </div>
    );
  }
  const { hours, goalHours, percent, reached } = result.progress;
  return (
    <div className="glass space-y-3 rounded-xl p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">{name}</p>
        <p className="tabular text-xs text-muted">{Math.round(hours).toLocaleString("vi-VN")} / {goalHours.toLocaleString("vi-VN")} giờ</p>
      </div>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${reached ? "bg-jade" : "bg-gradient-to-r from-accent to-accent-2"}`} style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-muted">
        {reached ? "Đã đạt mốc giờ xem 12 tháng." : `Còn ${Math.max(0, Math.round(goalHours - hours)).toLocaleString("vi-VN")} giờ nữa tới mốc hiện tại (4.000 giờ — YouTube có thể nâng lên 8.000 giờ).`}
      </p>
    </div>
  );
}

async function Covers() {
  const list = await cachedSeriesCards(await viewChannel());
  if (!list.length)
    return (
      <div className="glass rounded-2xl !border-dashed p-10 text-center">
        <p className="mb-4 text-muted">Chưa có truyện nào. Viết một ý tưởng, AI dựng story bible cho bạn.</p>
        <Link href="/series/new" className="btn-primary">
          Tạo truyện đầu tiên
        </Link>
      </div>
    );
  return (
    <ul className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {list.map((s, i) => (
        <li key={s.id}>
          <SeriesCover s={s} index={i} />
        </li>
      ))}
    </ul>
  );
}

async function RecentVideos() {
  await connection();
  const [list, stats] = await Promise.all([videoCards({ limit: 8, channel: await viewChannel() }), readStatsSnapshot()]);
  if (!list.length) return <p className="text-sm text-muted">Chưa có video. Duyệt một chương là video tự render.</p>;
  return (
    <>
      <LiveRefresh initial={stats.metaAt} />
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {list.map((v, i) => (
          <li key={v.id}>
            <VideoTile v={v} snapshot={stats.videos} index={i} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Lượt gọi AI trong ngày quota (reset ~14–15h giờ Việt Nam). */
async function UsageToday() {
  await connection();
  const rows = (await db().select().from(aiUsage).where(eq(aiUsage.day, quotaDay())).orderBy(desc(aiUsage.calls))).filter((r) => !r.model.startsWith("_"));
  return (
    <section className="glass reveal space-y-4 rounded-xl p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">AI đã dùng hôm nay</h2>
        <Link href="/usage" className="text-sm text-muted hover:text-foreground">
          Xem hạn mức
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Chưa gọi AI lần nào trong ngày. Quota Gemini free reset khoảng 14–15h.</p>
      ) : (
        <ul className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const brand = brandOfModel(r.model);
            return (
              <li key={r.model} className="flex items-center justify-between gap-4 border-b border-border/60 py-2">
                <span className="flex min-w-0 items-center gap-2.5">
                  {brand ? <BrandIcon id={brand} size={16} /> : <span className="h-4 w-4" />}
                  <span className="truncate">{r.model}</span>
                </span>
                <span className={`tabular ${r.limited ? "text-danger" : "text-muted"}`}>
                  {r.calls} lượt{r.limited ? ", hết quota" : ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
