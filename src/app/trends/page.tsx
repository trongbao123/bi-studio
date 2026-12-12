import { ChannelTabs } from "@/components/studio/channel-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import type { Metadata } from "next";
import { Suspense } from "react";
import { scanTrendsAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { cachedTrends } from "@/lib/cached";
import Link from "next/link";
import { isTrendChannel, TREND_CHANNELS, type TrendChannel, type TrendVideo } from "@/lib/trends";
import { viewChannel } from "@/lib/channel-filter";

export const metadata: Metadata = { title: "Xu hướng" };

const CHANNEL_LABEL: Record<TrendChannel, string> = { "chuyen-doi": "Chuyện Đời Lắng Đọng", "lich-su": "Sử Ký Kể Chuyện" };

/** Báo cáo xu hướng của kênh đang chọn (mỗi kênh một bản quét riêng). */
export default function TrendsPage({ searchParams }: PageProps<"/trends">) {
  return (
    <div className="page-wrap space-y-4">
      <PageHeader title="Xu hướng" />
      <ChannelTabs />
      <Suspense fallback={<p role="status" className="glass rounded-2xl p-4 text-base text-muted">Đang tải báo cáo xu hướng…</p>}>
        <ChannelReport searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Kênh đang chọn ở thanh trên; "Tất cả kênh" thì chọn bằng nút ngay trên trang (`?kenh=`). */
async function ChannelReport({ searchParams }: Pick<PageProps<"/trends">, "searchParams">) {
  const [{ kenh }, view] = await Promise.all([searchParams, viewChannel()]);
  const picked = typeof kenh === "string" && isTrendChannel(kenh) ? kenh : undefined;
  const channel: TrendChannel = isTrendChannel(view) ? view : picked ?? TREND_CHANNELS[0];
  return <>
    {!isTrendChannel(view) && (
      <nav aria-label="Chọn kênh" className="flex flex-wrap gap-2 text-base">
        {TREND_CHANNELS.map((c) => <Link key={c} href={`/trends?kenh=${c}`} aria-current={c === channel ? "page" : undefined}
          className="flex min-h-11 items-center rounded-xl border border-border px-4 text-zinc-300 hover:bg-white/5 aria-[current=page]:border-indigo-300/40 aria-[current=page]:bg-indigo-400/20 aria-[current=page]:font-semibold aria-[current=page]:text-white">{CHANNEL_LABEL[c]}</Link>)}
      </nav>
    )}
    <Report channel={channel} />
  </>;
}

const vnTime = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const num = (n: number | null) => (n == null ? "—" : n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : String(Math.round(n)));

async function Report({ channel }: { channel: TrendChannel }) {
  const report = await cachedTrends(channel);
  const i = report?.insights;
  return (
    <>
      {i && (
        <>
          <Section title="Việc nên làm cho kênh">
            <List items={i.actions} ordered />
          </Section>
          <Section title="Tóm tắt">
            <p className="text-base leading-relaxed">{i.summary}</p>
          </Section>
          <Section title="Chủ đề nóng">
            <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {i.hotTopics.map((t) => (
                <li key={t.topic} className="space-y-1 rounded-xl bg-white/[.04] p-3 text-base">
                  <b>{t.topic}</b>
                  <p className="text-muted">{t.why}</p>
                  <p className="text-sm text-muted/80">{t.evidence}</p>
                </li>
              ))}
            </ul>
          </Section>
          <details className="glass rounded-2xl p-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-xl font-bold">Mẫu tiêu đề, thumbnail, hook</summary>
            <div className="mt-3 space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Mẫu tiêu đề"><List items={i.titlePatterns} /></Section>
            <Section title="Mẫu thumbnail"><List items={i.thumbnailPatterns} /></Section>
            <Section title="Hook mở truyện"><List items={i.hooks} /></Section>
            <Section title="Khán giả muốn gì"><List items={i.audienceWants} /></Section>
          </div>
          <Section title="Từ khóa đang lên">
            <ul className="flex flex-wrap gap-2">
              {i.risingKeywords.map((k) => (
                <li key={k.keyword} title={k.note} className="rounded-full bg-white/[.06] px-3 py-1.5 text-base">
                  {k.keyword}
                  {k.note && <span className="ml-2 text-sm text-muted">{k.note}</span>}
                </li>
              ))}
            </ul>
          </Section>
            </div>
          </details>
        </>
      )}
      {report && !i && <p className="glass rounded-2xl p-4 text-base text-muted">Đã có dữ liệu thô nhưng AI chưa tóm tắt được. Bấm “Quét lại” để thử lần nữa.</p>}
      {!report && <p className="glass rounded-2xl p-4 text-base text-muted">Kênh này chưa quét xu hướng lần nào. Bấm “Quét lại” để lấy gợi ý đề tài đầu tiên.</p>}
      <Section title="Quét xu hướng">
        <p className="text-base text-muted">
          {report ? `Quét lần cuối: ${vnTime(report.scannedAt)}.` : "Chưa quét lần nào."} Tự quét tối đa 1 lần mỗi ngày, mỗi lần khoảng 45 credit vidIQ.
        </p>
        <ActionForm action={scanTrendsAction} submitLabel="Quét lại" pendingLabel="Đang gửi…" variant="secondary" buttonClassName="min-h-12 px-5 text-base" />
      </Section>
      {report && (
        <>
          <details className="glass rounded-2xl p-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-xl font-bold">Video đang nổi</summary>
            <div className="mt-2"><Videos list={report.raw.trending} /></div>
          </details>
          <details className="glass rounded-2xl p-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-xl font-bold">Video có lượt xem vượt xa kênh</summary>
            <div className="mt-2"><Videos list={report.raw.outliers} /></div>
          </details>
        </>
      )}
    </>
  );
}

function List({ items, ordered }: { items: string[]; ordered?: boolean }) {
  if (!items.length) return <p className="text-base text-muted">Chưa có.</p>;
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={`space-y-2 pl-5 text-base leading-relaxed ${ordered ? "list-decimal" : "list-disc"}`}>
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </Tag>
  );
}

function Videos({ list }: { list: TrendVideo[] }) {
  if (!list.length) return <p className="text-base text-muted">Chưa có dữ liệu.</p>;
  return (
    <ul className="divide-y divide-border">
      {list.map((v) => (
        <li key={v.url ?? v.title} className="flex items-center gap-3 py-3">
          {v.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài từ YouTube, không cần tối ưu bằng next/image
            <img src={v.thumbnail} alt="" loading="lazy" className="aspect-video w-20 shrink-0 rounded-md object-cover" />
          ) : (
            <span className="aspect-video w-20 shrink-0 rounded-md bg-white/[.04]" />
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            {v.url ? (
              <a href={v.url} target="_blank" rel="noreferrer" title={v.title} className="line-clamp-2 text-base font-medium leading-snug hover:underline">
                {v.title}
              </a>
            ) : (
              <span title={v.title} className="line-clamp-2 text-base font-medium leading-snug">{v.title}</span>
            )}
            <p className="truncate text-sm text-muted">
              {v.channel ?? "—"}
              {v.publishedAt ? ` · ${v.publishedAt.slice(0, 10)}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right text-sm text-muted">
            <b className="block text-base text-foreground">{num(v.views)} lượt xem</b>
            {v.vph != null && <span className="block">{num(v.vph)}/giờ</span>}
            {v.outlierScore != null && <span className="block">vượt kênh ×{v.outlierScore}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}
