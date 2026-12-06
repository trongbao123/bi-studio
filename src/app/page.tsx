import { desc, eq } from "drizzle-orm";
import { LiveRefresh } from "@/components/live-refresh";
import { ArrowRight, CheckCircle2, CircleAlert, Clapperboard, FileClock, Gauge, Plus, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BrandIcon, brandOfModel } from "@/components/brand-icons";
import { CountUp } from "@/components/count-up";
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

export default function HomePage() {
  return (
    <div className="space-y-12">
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

      <section className="space-y-5">
        <SectionTitle title="Truyện của kênh" href="/series" action="Xem tất cả" />
        <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
          <Covers />
        </Suspense>
      </section>

      <section className="space-y-5">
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
      <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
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
    { n: c.rendering, label: "video đang làm", tone: "text-accent-2", href: "/videos?loc=running" },
    { n: c.ready, label: "chờ đăng", tone: "text-foreground", href: "/videos?loc=ready" },
    { n: c.scheduled, label: "đã lên lịch", tone: "text-jade", href: "/videos?loc=published" },
    { n: c.published, label: "đã đăng", tone: "text-foreground", href: "/videos?loc=published" },
  ];
  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
        <div className="max-w-3xl">
          <p className="eyebrow reveal">Bi-Studio · Tổng quan</p>
          <h1 className="display reveal mt-3 text-5xl sm:text-6xl lg:text-7xl" style={{ "--i": 1 } as React.CSSProperties}>
            Hôm nay xưởng
            <br />
            làm gì?
          </h1>
          <p className="reveal mt-4 max-w-xl text-base text-muted" style={{ "--i": 2 } as React.CSSProperties}>
            {c.rendering > 0
              ? `${c.rendering} video đang được dựng. Bạn chỉ cần xử lý những việc cần làm bên dưới.`
              : "Viết một ý tưởng, duyệt chương, video tự dựng và đăng lên kênh."}
          </p>
        </div>
        <div className="reveal flex flex-wrap gap-3" style={{ "--i": 3 } as React.CSSProperties}>
          <Link href="/series/new" className="btn-primary flex items-center gap-2 !px-5 !py-3 !text-base">
            <Plus size={18} strokeWidth={2.4} /> Truyện mới
          </Link>
          <Link href="/videos" className="btn-secondary flex items-center gap-2 !px-5 !py-3 !text-base">
            <Clapperboard size={18} /> Xem video
          </Link>
        </div>
      </header>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((it, idx) => (
          <li key={it.label} className="reveal" style={{ "--i": idx + 1 } as React.CSSProperties}>
            <Link href={it.href} className="lift glass block rounded-2xl p-4">
              <b className={`display block text-4xl sm:text-5xl ${it.tone === "text-foreground" ? "" : ""}`}>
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
  const { drafts, broken } = await todo(await viewChannel());
  const total = drafts.length + broken.length;
  if (!total)
    return (
      <section className="glass reveal flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6" aria-label="Việc cần làm">
        <div className="flex items-center gap-4">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300">
            <CheckCircle2 size={24} />
          </span>
          <div>
            <h2 className="text-lg font-bold">Không có việc nào cần bạn xử lý</h2>
            <p className="text-sm text-muted">Mọi chương đã duyệt, không video nào lỗi.</p>
          </div>
        </div>
        <Link href="/series" className="btn-secondary">
          Viết chương tiếp theo
        </Link>
      </section>
    );
  return (
    <section className="space-y-4" aria-label="Việc cần làm">
      <div className="flex items-baseline gap-3">
        <h2 className="text-xl font-extrabold tracking-tight">Việc cần làm</h2>
        <span className="chip chip-warn">{total}</span>
      </div>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {drafts.map((d, i) => (
          <li key={`d${d.id}`} className="reveal" style={{ "--i": i } as React.CSSProperties}>
            <ActionCard
              tone="warn"
              icon={<FileClock size={20} />}
              kicker={`${d.seriesTitle} · chương ${d.number}`}
              title={d.title}
              hint="Chương mới viết xong, đang chờ bạn đọc và duyệt."
              href={`/chapters/${d.id}`}
              cta="Duyệt chương"
            />
          </li>
        ))}
        {broken.map((b, i) => (
          <li key={`b${b.id}`} className="reveal" style={{ "--i": drafts.length + i } as React.CSSProperties}>
            <ActionCard
              tone="bad"
              icon={<CircleAlert size={20} />}
              kicker={`${b.seriesTitle} · chương ${b.chapterNo}`}
              title={b.status === "failed" ? "Render bị lỗi" : "Upload YouTube bị lỗi"}
              hint={(b.status === "failed" ? b.error : b.uploadError) ?? "Mở video để xem chi tiết."}
              href={`/videos/${b.id}`}
              cta="Xem và sửa"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ActionCard({ tone, icon, kicker, title, hint, href, cta }: { tone: "warn" | "bad"; icon: React.ReactNode; kicker: string; title: string; hint: string; href: string; cta: string }) {
  const edge = tone === "warn" ? "border-amber-400/25 hover:border-amber-400/50" : "border-rose-400/30 hover:border-rose-400/60";
  const badge = tone === "warn" ? "bg-amber-400/15 text-amber-300" : "bg-rose-500/20 text-rose-300";
  return (
    <div className={`lift glass flex h-full flex-col gap-3 rounded-2xl p-5 ${edge}`} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 190px" }}>
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${badge}`}>{icon}</span>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted">{kicker}</p>
          <h3 className="line-clamp-2 font-semibold leading-snug">{title}</h3>
        </div>
      </div>
      <p className="line-clamp-2 flex-1 text-sm text-muted">{hint}</p>
      <Link href={href} className="btn-primary flex items-center justify-center gap-2 text-center">
        {cta} <ArrowRight size={15} />
      </Link>
    </div>
  );
}

const HIGHLIGHTS_SAMPLE_SIZE = 30;
const MS_PER_HOUR = 3_600_000;
const HOURS_PER_DAY = 24;
const MS_PER_DAY = HOURS_PER_DAY * MS_PER_HOUR;
/** Video đăng chưa đủ 3 ngày thì view còn thấp vì MỚI, không phải vì YẾU — loại khỏi so sánh "yếu nhất". */
const DAYS_BEFORE_COUNTING_AS_WEAK = 3;
const MIN_AGE_FOR_WORST_MS = DAYS_BEFORE_COUNTING_AS_WEAK * MS_PER_DAY;
/** Cỡ icon tiêu đề mục (Video đáng chú ý / Tiến độ kiếm tiền). */
const SECTION_ICON_SIZE = 20;

/**
 * Video đang kéo kênh lên (nhiều view nhất) và video yếu nhất trong các tập đã đăng gần đây —
 * trả lời thẳng "video nào kéo/giết kênh" mà không gọi thêm API ngoài (chỉ dùng số liệu đã đồng bộ sẵn).
 * Chỉ so VIDEO DÀI với nhau (Short lượt xem tự nhiên cao hơn hẳn, so lẫn sai lệch), và "yếu nhất" bỏ qua
 * video đăng chưa đủ `MIN_AGE_FOR_WORST_MS` (mới đăng vài giờ, 0 view, chưa phải "yếu" thật).
 */
async function Highlights() {
  await connection();
  const [list, stats] = await Promise.all([
    videoCards({ statuses: ["published"], limit: HIGHLIGHTS_SAMPLE_SIZE, channel: await viewChannel() }),
    readStatsSnapshot(),
  ]);
  const now = new Date().getTime();
  const longForm = list.flatMap((v) => {
    if (v.shortClip || !v.youtubeVideoId) return [];
    const views = stats.videos[v.youtubeVideoId]?.views;
    const ageMs = v.publishAt ? now - new Date(v.publishAt).getTime() : 0;
    return views != null ? [{ v, views, ageMs }] : [];
  });
  if (longForm.length < 2) return null;
  const best = longForm.reduce((a, b) => (b.views > a.views ? b : a));
  const worstCandidates = longForm.filter((row) => row.ageMs >= MIN_AGE_FOR_WORST_MS);
  const worst = worstCandidates.length ? worstCandidates.reduce((a, b) => (b.views < a.views ? b : a)) : null;
  if (!worst || best.v.id === worst.v.id) return null;
  return (
    <section className="space-y-4" aria-label="Video đáng chú ý">
      <h2 className="text-xl font-extrabold tracking-tight">Video đáng chú ý</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <HighlightCard tone="up" label="Kéo kênh lên nhiều nhất" title={videoTitle(best.v)} views={best.views} href={`/videos/${best.v.id}`} />
        <HighlightCard tone="down" label="Yếu nhất — nên xem lại" title={videoTitle(worst.v)} views={worst.views} href={`/videos/${worst.v.id}`} />
      </div>
      <p className="text-xs text-muted">So video dài trong {longForm.length} tập đã đăng gần nhất có số liệu (bỏ qua video mới đăng dưới 3 ngày). Muốn biết vì sao (CTR, giữ chân) → mở <Link href="/studio/analytics" className="text-accent-2 hover:underline">Phân tích</Link>.</p>
    </section>
  );
}

function HighlightCard({ tone, label, title, views, href }: { tone: "up" | "down"; label: string; title: string; views: number; href: string }) {
  const Icon = tone === "up" ? TrendingUp : TrendingDown;
  const edge = tone === "up" ? "border-jade/30 hover:border-jade/55" : "border-rose-400/30 hover:border-rose-400/55";
  const badge = tone === "up" ? "bg-jade/15 text-jade" : "bg-rose-500/20 text-rose-300";
  return (
    <Link href={href} className={`lift glass flex items-center gap-4 rounded-2xl p-5 ${edge}`}>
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
    <section className="space-y-4" aria-label="Tiến độ kiếm tiền">
      <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight"><Gauge size={SECTION_ICON_SIZE} aria-hidden="true" className="text-gold" /> Tiến độ kiếm tiền</h2>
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
      <div className="glass space-y-2 rounded-2xl p-5">
        <p className="text-sm font-semibold">{name}</p>
        <p className="text-sm text-muted">{result?.error ?? "Chưa có số liệu — chờ lượt đồng bộ đầu tiên."}</p>
        {result?.reconnect && <a href={`/api/youtube/connect?channel=${encodeURIComponent(channel)}`} className="text-sm text-accent-2 hover:underline">Kết nối lại YouTube</a>}
      </div>
    );
  }
  const { hours, goalHours, percent, reached } = result.progress;
  return (
    <div className="glass space-y-3 rounded-2xl p-5">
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
    <section className="glass reveal space-y-4 rounded-3xl p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight">AI đã dùng hôm nay</h2>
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
