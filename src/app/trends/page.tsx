import { PageHeader } from "@/components/page-header";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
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
    <div className="w-full space-y-6">
      <PageHeader title="Xu hướng" description="Mỗi kênh quét ngách riêng (vidIQ, 30 ngày) để gợi ý đề tài, tiêu đề, thumbnail." />
      <Suspense fallback={<p className="text-sm text-muted">Đang tải…</p>}>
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
      <nav aria-label="Chọn kênh" className="flex gap-1 text-sm">
        {TREND_CHANNELS.map((c) => <Link key={c} href={`/trends?kenh=${c}`} aria-current={c === channel ? "page" : undefined}
          className="rounded-md px-3 py-1.5 text-zinc-400 hover:bg-white/5 aria-[current=page]:bg-white/10 aria-[current=page]:font-semibold aria-[current=page]:text-white">{CHANNEL_LABEL[c]}</Link>)}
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
      <section className="flex flex-wrap items-center justify-between gap-4 glass reveal rounded-xl p-3">
        <p className="text-sm text-muted">
          {report ? `Quét lần cuối: ${vnTime(report.scannedAt)}` : "Chưa quét lần nào."} Tự quét tối đa 1 lần/ngày, mỗi lần ~45 credit vidIQ.
        </p>
        <ActionForm action={scanTrendsAction} submitLabel="Quét lại" pendingLabel="Đang gửi…" variant="secondary" />
      </section>
      {report && !i && <p className="text-sm text-muted">Đã có dữ liệu thô nhưng AI chưa tóm tắt được — quét lại để thử lần nữa.</p>}
      {i && (
        <>
          <Block title="Tóm tắt">
            <p className="max-w-3xl text-sm leading-relaxed">{i.summary}</p>
          </Block>
          <Block title="Việc nên làm cho kênh">
            <List items={i.actions} ordered />
          </Block>
          <Block title="Chủ đề nóng">
            <ul className="grid gap-3 sm:grid-cols-2">
              {i.hotTopics.map((t) => (
                <li key={t.topic} className="glass reveal space-y-1 rounded-xl p-3 text-sm">
                  <b>{t.topic}</b>
                  <p className="text-muted">{t.why}</p>
                  <p className="text-xs text-muted/80">{t.evidence}</p>
                </li>
              ))}
            </ul>
          </Block>
          <div className="grid gap-6 lg:grid-cols-2">
            <Block title="Mẫu tiêu đề">
              <List items={i.titlePatterns} />
            </Block>
            <Block title="Mẫu thumbnail">
              <List items={i.thumbnailPatterns} />
            </Block>
            <Block title="Hook mở truyện">
              <List items={i.hooks} />
            </Block>
            <Block title="Khán giả muốn gì">
              <List items={i.audienceWants} />
            </Block>
          </div>
          <Block title="Từ khóa đang lên">
            <ul className="flex flex-wrap gap-2">
              {i.risingKeywords.map((k) => (
                <li key={k.keyword} title={k.note} className="glass rounded-full px-3 py-1 text-sm">
                  {k.keyword}
                  {k.note && <span className="ml-2 text-xs text-muted">{k.note}</span>}
                </li>
              ))}
            </ul>
          </Block>
        </>
      )}
      {report && (
        <>
          <Block title="Video trending">
            <Videos list={report.raw.trending} />
          </Block>
          <Block title="Video outlier (view vượt xa kênh)">
            <Videos list={report.raw.outliers} />
          </Block>
        </>
      )}
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function List({ items, ordered }: { items: string[]; ordered?: boolean }) {
  if (!items.length) return <p className="text-sm text-muted">Chưa có.</p>;
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={`space-y-2 pl-5 text-sm ${ordered ? "list-decimal" : "list-disc"}`}>
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </Tag>
  );
}

function Videos({ list }: { list: TrendVideo[] }) {
  if (!list.length) return <p className="text-sm text-muted">Chưa có dữ liệu.</p>;
  return (
    <ul className="glass reveal divide-y divide-border overflow-hidden rounded-xl">
      {list.map((v) => (
        <li key={v.url ?? v.title} className="flex items-center gap-3 px-3 py-2">
          {v.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài từ YouTube, không cần tối ưu bằng next/image
            <img src={v.thumbnail} alt="" loading="lazy" className="aspect-video w-20 shrink-0 rounded-md object-cover" />
          ) : (
            <span className="aspect-video w-20 shrink-0 rounded-md bg-white/[.04]" />
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            {v.url ? (
              <a href={v.url} target="_blank" rel="noreferrer" title={v.title} className="line-clamp-1 text-sm font-medium hover:underline">
                {v.title}
              </a>
            ) : (
              <span title={v.title} className="line-clamp-1 text-sm font-medium">{v.title}</span>
            )}
            <p className="truncate text-xs text-muted">
              {v.channel ?? "—"}
              {v.publishedAt ? ` · ${v.publishedAt.slice(0, 10)}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right text-xs text-muted">
            <b className="block text-sm text-foreground">{num(v.views)} view</b>
            {v.vph != null && <span className="block">{num(v.vph)}/giờ</span>}
            {v.outlierScore != null && <span className="block">outlier {v.outlierScore}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}
