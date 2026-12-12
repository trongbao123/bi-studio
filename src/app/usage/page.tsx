import { ChannelTabs } from "@/components/studio/channel-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChevronDown, ImageIcon, TrendingUp, Workflow } from "lucide-react";
import { BrandIcon } from "@/components/brand-icons";
import { Lamp } from "@/components/usage-lamp";
import { LAMP_TEXT, lampOf, nextReset, SOURCES, untilText, type Source, type SourceDay, type SourceId } from "@/lib/ai/sources";
import { LIMIT_SOURCE_TEXT, levelOf, type LimitBrand, type LimitLevel, type LimitRow, type LimitWindow } from "@/lib/limits";
import { cachedLimits, usageHistory } from "@/lib/cached";
import { configuredSources, lastQuotaDays, recentAiWork } from "@/lib/usage-data";

export const metadata: Metadata = { title: "Chi phí AI" };

export default function UsagePage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <PageHeader title="Chi phí AI" />
      <ChannelTabs />
      <Suspense fallback={<p role="status" className="glass rounded-2xl p-4 text-base text-muted">Đang tải số lượt đã dùng…</p>}>
        <Ledger />
      </Suspense>
      <Suspense fallback={<p role="status" className="glass rounded-2xl p-4 text-base text-muted">Đang hỏi hạn mức các nguồn AI…</p>}>
        <Limits />
      </Suspense>
      <Suspense fallback={null}>
        <Work />
      </Suspense>
    </div>
  );
}

const vnTime = (d: Date) => d.toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const unit = (s: Source) => (["cloudflare", "deepinfra", "image-paid", "chatgpt-image"].includes(s.id) ? "ảnh" : s.id === "voice" ? "đoạn" : "lượt");
const usd = (n: number) => `$${n < 0.1 ? n.toFixed(3) : n.toFixed(2)}`;

type DayCell = { limited?: boolean; partial?: boolean; calls?: number } | undefined;

function cellTitle(cell: DayCell): string | undefined {
  if (cell?.limited) return "Hết lượt hẳn ngày này";
  if (cell?.partial) return "Có model hết lượt, chạy bằng dự phòng";
  return undefined;
}

function cellTone(cell: DayCell): string {
  if (cell?.limited) return "font-semibold text-danger";
  if (cell?.partial) return "text-gold";
  return cell?.calls ? "" : "text-muted/40";
}

const LIMIT_SOURCE_TONE: Record<LimitRow["source"], string> = {
  api: "border-jade/40 text-jade",
  none: "border-border text-muted",
  estimate: "border-gold/40 text-gold",
  measured: "border-gold/40 text-gold",
};

function SourceMark({ s }: { s: Source }) {
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[.04]">
      {s.brand ? <BrandIcon id={s.brand} size={18} /> : <ImageIcon size={17} className="text-accent-2" />}
    </span>
  );
}

async function Ledger() {
  await connection();
  const days = lastQuotaDays(7);
  const [usage, configured] = await Promise.all([usageHistory(days), configuredSources()]);
  const today = usage[days[0]];
  const now = new Date();
  // Nguồn chính luôn hiện; nguồn dự phòng trả phí chỉ hiện khi có key hoặc đã dùng trong 7 ngày.
  const core: SourceId[] = ["claude-plan", "chatgpt-plan", "gemini-free", "voice", "cloudflare", "deepinfra"];
  const shown = SOURCES.filter((s) => core.includes(s.id) || configured[s.id] || days.some((d) => usage[d][s.id]?.calls));

  return (
    <>
      <Section title="Hôm nay">
        <ul className="divide-y divide-border">
          {shown.map((s) => (
            <SourceRow key={s.id} s={s} day={today[s.id]} configured={Boolean(configured[s.id])} now={now} />
          ))}
        </ul>
      </Section>

      <details className="glass rounded-2xl p-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-xl font-bold">7 ngày qua</summary>
        <div className="mt-2 space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-base">
              <thead>
                <tr className="border-b border-border text-left text-sm text-muted">
                  <th className="py-2 pr-3 font-medium">Nguồn</th>
                  {days.map((d, i) => (
                    <th key={d} className={`px-2 py-2 text-right font-medium tabular-nums ${i === 0 ? "text-foreground" : ""}`}>
                      {i === 0 ? "Nay" : dayLabel(d)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {shown.map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap py-2.5 pr-3">{s.name}</td>
                    {days.map((d) => {
                      const c = usage[d][s.id];
                      return (
                        <td
                          key={d}
                          title={cellTitle(c)}
                          className={`px-2 py-2.5 text-right tabular-nums ${cellTone(c)}`}
                        >
                          {c?.calls ?? "·"}
                          {(c?.limited || c?.partial) && <span className={`ml-1 inline-block h-1.5 w-1.5 -translate-y-0.5 rounded-full ${c.limited ? "bg-danger" : "bg-gold"}`} />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted">Ngày tính theo giờ Mỹ như Google (sang ngày mới lúc 15:00 giờ Việt Nam). Số vàng: có model hết lượt, app chạy bằng model dự phòng. Số đỏ: hết lượt hẳn.</p>
        </div>
      </details>
    </>
  );
}

function SourceRow({ s, day, configured, now }: { s: Source; day?: SourceDay; configured: boolean; now: Date }) {
  const lamp = lampOf(day, configured);
  const reset = nextReset(s.id, now);
  const calls = day?.calls ?? 0;
  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 py-3 hover:bg-white/[.02] sm:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_7rem_auto] [&::-webkit-details-marker]:hidden">
          <SourceMark s={s} />
          <span className="min-w-0">
            <span className="block truncate text-base font-medium">{s.name}</span>
            <span className="block truncate text-sm text-muted">{s.job}</span>
          </span>
          <span className="col-span-3 col-start-2 row-start-2 flex items-center gap-2 text-sm sm:col-span-1 sm:col-start-auto sm:row-start-auto">
            <Lamp lamp={lamp} />
            <span className={lamp === "limited" ? "text-danger" : lamp === "partial" ? "text-gold" : lamp === "active" ? "text-jade" : "text-muted"}>{LAMP_TEXT[lamp]}</span>
          </span>
          <span className="text-right">
            <span className="block text-xl font-semibold tabular-nums leading-none">{calls}</span>
            <span className="text-sm text-muted">
              {unit(s)}
              {s.unitUsd && calls ? ` · ≈ ${usd(calls * s.unitUsd)}` : ""}
            </span>
          </span>
          <ChevronDown size={16} className="hidden text-muted transition group-open:rotate-180 sm:block" />
        </summary>
        <div className="space-y-3 rounded-xl bg-black/10 px-4 py-3 text-base sm:ml-[3.25rem]">
          <p className="text-muted">
            {reset
              ? `${lamp === "limited" ? "Mở lại" : "Làm mới"} lúc ${vnTime(reset)} — ${untilText(reset, now)}.`
              : `${s.reset}.`}
            {s.billing === "plan" && " Hạn mức dùng chung với lúc bạn tự chat."}
            {s.billing === "paid" && s.unitUsd && ` Giá khoảng ${usd(s.unitUsd)} mỗi ${unit(s)}.`}
          </p>
          {day?.models.length ? (
            <ul className="space-y-1.5">
              {day.models.map((m) => (
                <li key={m.model} className="flex items-baseline justify-between gap-4">
                  <span className="truncate font-mono text-sm text-foreground/80">{m.model}</span>
                  <span className={`shrink-0 tabular-nums ${m.limited ? "text-danger" : ""}`}>
                    {m.calls} {m.limited && "· hết lượt"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{configured ? "Chưa có lượt nào hôm nay." : "Chưa kết nối — vào Cài đặt AI để thêm."}</p>
          )}
        </div>
      </details>
    </li>
  );
}

const STATUS: Record<string, string> = {
  queued: "Chờ render", rendering: "Đang render", ready: "Chờ đăng", published: "Đã đăng", failed: "Lỗi",
  awaiting_approval: "Chờ duyệt", held: "Giữ lại",
};
const short = (m: string | null) => (m ? m.replace(/ \(gói\)$/, " · gói") : "—");

async function Work() {
  await connection();
  const list = await recentAiWork(8);
  if (!list.length) return null;
  return (
    <details className="glass rounded-2xl p-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-xl font-bold">AI nào làm video nào</summary>
      <ul className="mt-2 divide-y divide-border/60">
        {list.map((v) => (
          <li key={v.id} className="space-y-1 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <Link href={`/videos/${v.id}`} className="min-w-0 truncate text-base font-medium hover:text-gold hover:underline">
                Chương {v.number} · {v.seriesTitle}
              </Link>
              <span className="shrink-0 text-sm text-muted">{STATUS[v.status] ?? v.status}</span>
            </div>
            <p className="text-sm text-muted">Viết tiêu đề, mô tả: <span className="font-mono text-foreground/80">{short(v.agent)}</span></p>
            <p className="text-sm text-muted">Vẽ ảnh: <span className="font-mono text-foreground/80">{short(v.images)}</span></p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted">Video dựng trước khi có ghi nhận sẽ hiện “—”.</p>
    </details>
  );
}

const BAR: Record<LimitLevel, string> = { ok: "bg-jade", warn: "bg-gold", danger: "bg-danger" };
const fmt = (n: number) => n.toLocaleString("vi-VN");
const vnDateTime = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function LimitMark({ brand }: { brand: LimitBrand }) {
  const box = "grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[.04]";
  if (brand === "grok") return <span aria-hidden="true" className={box}>G</span>;
  if (brand === "vidiq") return <span className={box}><TrendingUp size={17} className="text-accent-2" /></span>;
  if (brand === "github") return <span className={box}><Workflow size={17} className="text-accent-2" /></span>;
  return (
    <span className={box}>
      <BrandIcon id={brand} size={18} />
    </span>
  );
}

function WindowBar({ w, now }: { w: LimitWindow; now: Date }) {
  const level = levelOf(w.percent);
  const reset = w.resetsAt ? new Date(w.resetsAt) : null;
  const amount =
    w.used != null && w.total != null ? `${fmt(w.used)} / ${fmt(w.total)} ${w.unit}` : w.used != null ? `${fmt(w.used)} ${w.unit} (chưa rõ mốc)` : w.percent != null ? `${w.percent}%` : "—";
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm">
        <span className="truncate font-mono text-foreground/80">{w.label}</span>
        <span className="tabular-nums">
          {amount}
          {w.percent != null && w.used != null && w.total != null && <span className="text-muted"> · {w.percent}%</span>}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={w.percent ?? undefined} aria-valuemin={0} aria-valuemax={100} aria-label={w.label}>
        {w.percent != null && <div className={`h-full rounded-full ${BAR[level]}`} style={{ width: `${w.percent}%` }} />}
      </div>
      {reset && <p className="text-sm text-muted">Làm mới {vnDateTime(w.resetsAt!)} · {untilText(reset, now)}</p>}
    </div>
  );
}

function LimitCard({ row, now }: { row: LimitRow; now: Date }) {
  return (
    <li className="space-y-3 py-4">
      <div className="flex items-center gap-3">
        <LimitMark brand={row.brand} />
        <span className="min-w-0 flex-1 truncate text-base font-medium">{row.name}</span>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-sm ${LIMIT_SOURCE_TONE[row.source]}`}>
          {LIMIT_SOURCE_TEXT[row.source]}
        </span>
      </div>
      {row.windows.length > 0 && (
        <div className="space-y-3 sm:pl-12">
          {row.windows.map((w) => (
            <WindowBar key={w.label} w={w} now={now} />
          ))}
        </div>
      )}
      {(row.note || row.asOf) && (
        <p className="text-sm text-muted sm:pl-12">
          {row.note}
          {row.asOf && ` Đo lúc ${vnDateTime(row.asOf)}.`}
        </p>
      )}
    </li>
  );
}

async function Limits() {
  await connection();
  const rows = await cachedLimits();
  const now = new Date();
  return (
    <Section title="Hạn mức còn lại">
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <LimitCard key={r.id} row={r} now={now} />
        ))}
      </ul>
      <p className="text-sm text-muted">Số đọc từ nhà cung cấp được nhớ 5 phút. Neon và Vercel chưa có token đọc hạn mức nên chưa hiện.</p>
    </Section>
  );
}
