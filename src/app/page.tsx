import { CheckCircle2, ChevronRight, CircleAlert, Loader2 } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelHealthView, ImageQuotaAlertView } from "@/app/home-sections";
import { LiveRefresh } from "@/components/live-refresh";
import { Bone } from "@/components/skeletons";
import { videoTitle } from "@/components/studio-cards";
import { shortReason } from "@/app/videos/video-error";
import { assetUrl } from "@/lib/asset-url";
import { channelOptions, viewChannel } from "@/lib/channel-filter";
import { channelHealth } from "@/lib/channel-health";
import { describePublishAt, scheduleStrip, SCHEDULE_DAYS, type ScheduleDay } from "@/lib/home-schedule";
import { reviewScores, scheduledPublishAts } from "@/lib/home-queries";
import { buildLamps, isImageQuotaExhausted } from "@/lib/live/lamps";
import { readMonetizationSnapshot } from "@/lib/monetization-snapshot";
import { liveStatus } from "@/lib/usage-data";
import { readVideoInsightsSnapshot, type VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { counters, todo, videoCards, type VideoCard } from "@/lib/studio";
import { videoHubHref } from "@/lib/video-review";
import { readStatsSnapshot } from "@/lib/youtube-stats";

/** Số video chờ duyệt hiện thẳng trên màn hình đầu. */
const REVIEW_SHOWN = 4;
/** Điện thoại chỉ hiện 3 thẻ đầu để trang không dài thêm; thẻ thứ 4 dành cho lưới 2 và 4 cột. */
const REVIEW_SHOWN_MOBILE = 3;
const MS_PER_HOUR = 3_600_000;
const THUMB_WIDTH = 640;
const THUMB_HEIGHT = 360;
const ICON_SIZE = 20;
const CHEVRON_SIZE = 18;
const STATUS_ICON_SIZE = 24;
const HOURS_PER_DAY = 24;
const MONETIZED_CHANNELS = ["lich-su", "chuyen-doi"];
const TOUCH_TARGET = "min-h-12";

export default function HomePage() {
  return (
    <div className="page-wrap space-y-6 sm:space-y-8">
      <header className="space-y-1">
        <h1 className="display text-4xl sm:text-5xl">Hôm nay</h1>
        <Suspense fallback={<p className="h-6" />}>
          <TodayDate />
        </Suspense>
      </header>
      <Suspense fallback={null}>
        <ImageQuotaAlert />
      </Suspense>
      <Suspense fallback={<Bone className="h-72 w-full rounded-2xl" />}>
        <ReviewSection />
      </Suspense>
      <Suspense fallback={<Bone className="h-24 w-full rounded-2xl" />}>
        <LineSection />
      </Suspense>
      <Suspense fallback={<Bone className="h-40 w-full rounded-2xl" />}>
        <ChannelSection />
      </Suspense>
      <Suspense fallback={<Bone className="h-36 w-full rounded-2xl" />}>
        <ChannelHealthSection />
      </Suspense>
      <Suspense fallback={<Bone className="h-36 w-full rounded-2xl" />}>
        <ScheduleSection />
      </Suspense>
      <MoreLinks />
    </div>
  );
}

async function TodayDate() {
  await connection();
  return <p className="text-base text-muted">{new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "numeric", timeZone: "Asia/Ho_Chi_Minh" })}</p>;
}

function SectionHeading({ title, aside }: { title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-bold">{title}</h2>
      {aside}
    </div>
  );
}

/** Thumbnail video: ảnh YouTube nếu có, không thì ảnh app dựng; chưa có ảnh thì khung trống cùng tỉ lệ. */
function Thumb({ video, className }: { video: VideoCard; className: string }) {
  const src = video.ytThumb ?? (video.hasThumb ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : null);
  return (
    <div className={`relative aspect-video overflow-hidden rounded-xl bg-surface-3 ${className}`}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube (i.ytimg.com) hoặc GitHub Release qua redirect
        <img src={src} alt="" width={THUMB_WIDTH} height={THUMB_HEIGHT} decoding="async" className="size-full object-cover" />
      )}
    </div>
  );
}

function ScoreChip({ label, value }: { label: string; value: number | null }) {
  if (value === null) return null;
  return <span className="chip chip-idle !text-sm">{label} <b className="tabular">{Math.round(value)}</b></span>;
}

async function ReviewSection() {
  await connection();
  const channel = await viewChannel();
  const [counts, cards] = await Promise.all([counters(channel), videoCards({ statuses: ["awaiting_approval", "held"], limit: REVIEW_SHOWN, channel })]);
  const scores = await reviewScores(cards.map((card) => card.id));
  const now = new Date();
  if (!cards.length)
    return (
      <section aria-label="Cần bạn duyệt" className="glass flex items-center gap-3 rounded-2xl p-4">
        <CheckCircle2 size={STATUS_ICON_SIZE} className="shrink-0 text-ok" aria-hidden="true" />
        <p className="text-base font-medium">Không có video chờ duyệt ✓</p>
      </section>
    );
  const hidden = counts.review - cards.length;
  const hiddenOnMobile = hidden + Math.max(0, cards.length - REVIEW_SHOWN_MOBILE);
  return (
    <section aria-label="Cần bạn duyệt" className="space-y-3 rounded-2xl border border-amber-400/35 bg-amber-400/[.05] p-3 sm:p-5">
      <SectionHeading title="Cần bạn duyệt" aside={<span className="chip chip-warn !text-sm">{counts.review} video</span>} />
      <ul className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-4">
        {cards.map((card, index) => {
          const score = scores.get(card.id);
          return (
            <li key={card.id} className={`glass grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-3 rounded-xl p-3 lg:grid-cols-1 ${index >= REVIEW_SHOWN_MOBILE ? "max-lg:hidden" : ""}`}>
              <Thumb video={card} className="w-full" />
              <div className="min-w-0 space-y-1.5">
                <p className="line-clamp-2 text-base font-semibold leading-snug">{videoTitle(card)}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm text-muted">{describePublishAt(card.publishAt ? new Date(card.publishAt) : null, now)}</span>
                  <ScoreChip label="QC" value={score?.qc ?? null} />
                  <ScoreChip label="Kịch bản" value={score?.doctor ?? null} />
                </div>
              </div>
              <Link href={videoHubHref(card.status, card.id)} className={`btn-primary col-span-2 flex items-center justify-center !text-base ${TOUCH_TARGET} lg:col-span-1`}>
                Xem &amp; duyệt
              </Link>
            </li>
          );
        })}
      </ul>
      {hiddenOnMobile > 0 && (
        <Link href="/videos?loc=review" className={`flex items-center justify-between gap-2 px-1 text-base font-medium text-gold ${TOUCH_TARGET} ${hidden > 0 ? "" : "lg:hidden"}`}>
          <span>Còn <span className="lg:hidden">{hiddenOnMobile}</span><span className="max-lg:hidden">{hidden}</span> video nữa chờ duyệt</span> <ChevronRight size={CHEVRON_SIZE} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

async function LineSection() {
  await connection();
  const channel = await viewChannel();
  const [counts, running, pending] = await Promise.all([counters(channel), videoCards({ statuses: ["rendering"], limit: 1, channel }), todo(channel)]);
  const current = running[0] ?? null;
  const failure = pending.broken[0] ?? null;
  return (
    <section aria-label="Dây chuyền" className="glass space-y-1 rounded-2xl p-2">
      <h2 className="px-3 pt-2 text-xl font-bold">Dây chuyền</h2>
      <Link href="/videos?loc=running" className={`flex items-center gap-3 rounded-xl px-3 py-2 ${TOUCH_TARGET} hover:bg-white/[.04]`}>
        {counts.building > 0 ? <Loader2 size={ICON_SIZE} className="shrink-0 animate-spin text-accent-2" aria-hidden="true" /> : <CheckCircle2 size={ICON_SIZE} className="shrink-0 text-muted" aria-hidden="true" />}
        <span className="min-w-0 flex-1 text-base">
          {counts.building > 0 ? (
            <>Đang dựng {current ? `chương ${current.chapterNo}` : `${counts.building} video`}{current?.live ? ` — ${current.live}` : ""}{counts.building > 1 ? ` (+${counts.building - 1} video nữa)` : ""}</>
          ) : (
            <span className="text-muted">Không có video nào đang dựng</span>
          )}
          {counts.waiting > 0 && <span className="block text-sm text-muted">{counts.waiting} video đang chờ tới lượt dựng</span>}
        </span>
        <ChevronRight size={CHEVRON_SIZE} className="shrink-0 text-muted" aria-hidden="true" />
      </Link>
      {failure && (
        <Link href={videoHubHref(failure.status, failure.id)} className={`flex items-center gap-3 rounded-xl bg-rose-500/10 px-3 py-2 ${TOUCH_TARGET}`}>
          <CircleAlert size={ICON_SIZE} className="shrink-0 text-bad" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-base">
            <span className="font-medium text-rose-200">{failure.status === "failed" ? "Lỗi dựng" : "Lỗi đăng"}</span> chương {failure.chapterNo} — {shortReason((failure.status === "failed" ? failure.error : failure.uploadError) ?? "")}
          </span>
          <ChevronRight size={CHEVRON_SIZE} className="shrink-0 text-muted" aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

/** Hết lượt vẽ ảnh? Lỗi đọc trạng thái chỉ ghi log và coi như còn lượt — cảnh báo phụ không được chặn trang Hôm nay. */
async function isImageQuotaOut(): Promise<boolean> {
  try {
    const status = await liveStatus();
    const lamps = buildLamps(status);

    return isImageQuotaExhausted(lamps);
  } catch (error) {
    console.error("home: không đọc được trạng thái AI", error);

    return false;
  }
}

/** Snapshot insights; lỗi đọc chỉ ghi log và trả rỗng để khối hiện "chưa có số" thay vì vỡ trang. */
async function readInsightsOrEmpty(): Promise<VideoInsightsSnapshot> {
  try {
    return await readVideoInsightsSnapshot();
  } catch (error) {
    console.error("home: không đọc được snapshot insights", error);

    return {};
  }
}

/** Cảnh báo đỏ khi mọi nguồn vẽ ảnh hết lượt. */
async function ImageQuotaAlert() {
  await connection();
  const exhausted = await isImageQuotaOut();

  return <ImageQuotaAlertView exhausted={exhausted} />;
}

/** Sức khoẻ từng kênh đang theo dõi. */
async function ChannelHealthSection() {
  await connection();
  const channel = await viewChannel();
  const options = await channelOptions(MONETIZED_CHANNELS);
  const shown = channel ? options.filter((option) => option.key === channel) : options;
  const snapshot = await readInsightsOrEmpty();
  const shownKeys = shown.map((option) => option.key);
  const health = channelHealth(snapshot, shownKeys, new Date().getTime());
  const nameEntries = shown.map((option) => [option.key, option.name]);
  const names = Object.fromEntries(nameEntries);

  return <ChannelHealthView health={health} names={names} />;
}

function sinceLabel(from: Date, now: Date): string {
  const hours = Math.max(1, Math.round((now.getTime() - from.getTime()) / MS_PER_HOUR));
  return hours < HOURS_PER_DAY ? `sau ${hours} giờ` : `sau ${Math.round(hours / HOURS_PER_DAY)} ngày`;
}

async function ChannelSection() {
  await connection();
  const channel = await viewChannel();
  const [options, snapshot, stats, latest] = await Promise.all([
    channelOptions(MONETIZED_CHANNELS),
    readMonetizationSnapshot(),
    readStatsSnapshot(),
    videoCards({ statuses: ["published"], kind: "episode", limit: 1, channel }),
  ]);
  const shown = channel ? options.filter((option) => option.key === channel) : options;
  const video = latest[0] ?? null;
  const views = video?.youtubeVideoId ? stats.videos[video.youtubeVideoId]?.views : undefined;
  const now = new Date();
  return (
    <section aria-label="Kênh" className="glass space-y-4 rounded-2xl p-4">
      <LiveRefresh initial={stats.metaAt} />
      <SectionHeading title={channel ? (shown[0]?.name ?? "Kênh") : "Tất cả kênh"} aside={<Link href="/studio/analytics" className={`flex items-center text-base text-accent-2 ${TOUCH_TARGET}`}>Phân tích</Link>} />
      {video && views !== undefined ? (
        <Link href={`/videos/${video.id}`} className="block space-y-0.5">
          <p className="text-sm text-muted">Video mới nhất {video.publishAt ? sinceLabel(new Date(video.publishAt), now) : ""}</p>
          <p className="tabular text-4xl font-extrabold">{views.toLocaleString("vi-VN")} <span className="text-base font-medium text-muted">lượt xem</span></p>
          <p className="truncate text-base text-muted">{videoTitle(video)}</p>
        </Link>
      ) : (
        <p className="text-base text-muted">Chưa có số liệu lượt xem của video mới nhất.</p>
      )}
      <ul className="space-y-3">
        {shown.map((option) => {
          const monetization = snapshot.channels[option.key];
          const progress = monetization?.progress;
          return (
            <li key={option.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-base">
                <span className="font-medium">{shown.length > 1 ? option.name : "Giờ xem kiếm tiền"}</span>
                <span className="tabular text-muted">{progress ? `${Math.round(progress.hours).toLocaleString("vi-VN")} / ${progress.goalHours.toLocaleString("vi-VN")} giờ` : (monetization?.error ?? "Chưa có số liệu")}</span>
              </div>
              {progress && (
                <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-white/10">
                  <div className={`h-full rounded-full ${progress.reached ? "bg-jade" : "bg-gradient-to-r from-accent to-accent-2"}`} style={{ width: `${progress.percent}%` }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Một câu tóm tắt ngày trống trong dải lịch. */
function gapSummary(gaps: ScheduleDay[], totalDays: number): string {
  if (gaps.length === totalDays) return `Chưa có video nào hẹn đăng trong ${totalDays} ngày tới.`;
  if (!gaps.length) return `Đủ video cho cả ${totalDays} ngày.`;
  return `Thiếu video ngày ${gaps.map((day) => `${day.dayOfMonth}/${Number(day.dayKey.slice(5, 7))}`).join(", ")}.`;
}

async function ScheduleSection() {
  await connection();
  const now = new Date();
  const strip = scheduleStrip(await scheduledPublishAts(await viewChannel(), now), now);
  const gaps = strip.filter((day) => day.empty);
  return (
    <section aria-label={`Lịch đăng ${SCHEDULE_DAYS} ngày tới`} className="glass space-y-3 rounded-2xl p-4">
      <SectionHeading title={`Lịch đăng ${SCHEDULE_DAYS} ngày tới`} />
      <ol className="grid grid-cols-7 gap-1.5">
        {strip.map((day) => (
          <li key={day.dayKey} className={`flex min-h-16 flex-col items-center justify-center rounded-xl border px-0.5 py-1.5 text-center ${day.empty ? "border-rose-400/50 bg-rose-500/15 text-rose-200" : "border-jade/40 bg-jade/10"} ${day.isToday ? "ring-2 ring-white/40" : ""}`}>
            <span className="text-xs text-muted">{day.weekday}</span>
            <span className="text-lg font-bold leading-tight">{day.dayOfMonth}</span>
            <span className="text-xs font-semibold" aria-label={day.empty ? "Trống" : `${day.count} video`}>{day.empty ? "—" : `${day.count}▶`}</span>
          </li>
        ))}
      </ol>
      <p className={`text-base ${gaps.length ? "text-rose-200" : "text-muted"}`}>{gapSummary(gaps, strip.length)}</p>
    </section>
  );
}

const MORE_LINKS = [
  { href: "/series", label: "Truyện của kênh" },
  { href: "/videos", label: "Tất cả video" },
  { href: "/series", label: "Chương chờ duyệt" },
  { href: "/usage", label: "AI đã dùng hôm nay" },
];

function MoreLinks() {
  return (
    <nav aria-label="Xem thêm" className="space-y-2">
      <h2 className="text-xl font-bold">Xem thêm</h2>
      <ul className="grid grid-cols-2 gap-2 md:grid-cols-4 2xl:grid-cols-6">
        {MORE_LINKS.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className={`glass flex h-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-base leading-snug ${TOUCH_TARGET} hover:bg-white/[.04]`}>
              {link.label} <ChevronRight size={CHEVRON_SIZE} className="text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
