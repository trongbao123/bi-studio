"use client";

import { Eye, Hourglass, Users } from "lucide-react";
import Link from "next/link";
import { AnimatedCount } from "@/components/animated-count";
import { BrandIcon } from "@/components/brand-icons";
import { Lamp } from "@/components/usage-lamp";
import { LAMP_TEXT } from "@/lib/ai/sources";
import type { I2vStage } from "@/lib/flow/progress";
import { buildLamps } from "@/lib/live/lamps";
import { useLive } from "@/lib/live/store";
import type { ChannelStat, LiveStatus } from "@/lib/live/types";

const KAGGLE_STAGE_TEXT: Record<I2vStage, string> = { upload: "đang đẩy ảnh", queued: "chờ GPU", running: "đang tạo clip", download: "đang tạo clip", done: "xong" };

/** Một kênh trên thanh trên: giờ xem 12 tháng / 4.000 và sub / 1.000 (mốc YouTube Partner). */
export type MoneyChip = { name: string; hours: number | null; goalHours: number; subs: number | null; goalSubs: number; at: number | null };

type Props = {
  money?: MoneyChip[];
  /** Trạng thái server render lần đầu; SSE tới thì thay bằng bản mới. */
  initial: LiveStatus;
  initialChannelStat: ChannelStat | null;
  channel: string | null;
  channelUrl: string;
  /** Tổng view chỉ đo cho kênh gốc — đang xem kênh phụ thì ẩn để khỏi hiểu nhầm. */
  showViews?: boolean;
  /** Xem "Tất cả kênh": không có một kênh YouTube nào để mở → ẩn nút kênh (trước hiện nhầm kênh tu tiên đã ẩn). */
  showChannel?: boolean;
};

/** Phần tương tác của thanh trên cùng: video đang render, đèn AI, tổng view kênh — cập nhật realtime qua SSE. */
export function TopStatusLive({ initial, initialChannelStat, channel, channelUrl, showViews = true, showChannel = true, money = [] }: Props) {
  const live = useLive();
  const s = live.status ?? initial;
  const channelStat = live.stats?.channel ?? initialChannelStat;
  const lamps = buildLamps(s);
  const r = s.rendering;

  const pct = r?.pct != null ? Math.round(r.pct * 100) : null;

  return (
    <div className="flex w-full min-w-0 items-center gap-2 sm:gap-3">
      {/* Pill pipeline: cyan phát sáng khi đang dựng, xanh ngọc khi rảnh. Bấm để mở đúng video. */}
      <div className="mr-auto flex min-w-0 items-center gap-2 text-sm">
        {r && (
          <Link href={`/videos/${r.id}`} title="Mở video đang dựng" className="chip chip-run relative min-w-0 !max-w-[min(22rem,52vw)] gap-2 !py-1.5">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-accent-2" />
            <span className="truncate">
              Đang dựng chương {r.number}
              {r.live ? ` · ${r.live}` : ""}
              {pct != null ? ` · ${pct}%` : ""}
            </span>
            {pct != null && (
              <span aria-hidden className="absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full bg-white/10">
                <span className="block h-full rounded-full bg-accent-2 transition-[width] duration-700" style={{ width: `${pct}%` }} />
              </span>
            )}
          </Link>
        )}
        {!r && s.queued > 0 && (
          <Link href="/videos?loc=running" className="chip chip-warn">
            {s.queued} video đang chờ dựng
          </Link>
        )}
        {!r && !s.queued && (
          <span className="chip chip-ok">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> <span className="hidden sm:inline">Xưởng đang rảnh</span>
            <span className="sm:hidden">Rảnh</span>
          </span>
        )}
        {s.queued > 0 && r && <span className="hidden shrink-0 text-xs text-muted md:inline">+{s.queued} chờ</span>}
        {s.kaggle && r && (
          <Link
            href={`/videos/${r.id}`}
            title="Clip động: ảnh → video 4–5 giây trên GPU free của Kaggle"
            className="chip chip-idle !hidden shrink-0 md:!inline-flex"
          >
            <BrandIcon id="kaggle" size={13} />
            <span>
              Kaggle: {KAGGLE_STAGE_TEXT[s.kaggle.stage]}
              {s.kaggle.total ? ` ${s.kaggle.done}/${s.kaggle.total}` : ""}
            </span>
          </Link>
        )}
      </div>
      {money.length > 0 && (
        <Link href="/#monetization" aria-label="Tiến độ kiếm tiền" className="hidden shrink-0 items-center gap-0.5 rounded-xl border border-border bg-white/[.03] px-1 py-1 text-xs hover:border-accent/40 lg:flex">
          {money.map((m) => <MoneyPill key={m.name} chip={m} compact={money.length > 1} />)}
        </Link>
      )}
      <Link href="/usage" aria-label="Xem hạn mức AI" className="hidden shrink-0 items-center gap-0.5 rounded-xl border border-border bg-white/[.03] px-1 py-1 hover:border-accent/40 lg:flex">
        {lamps.map((l) => (
          <span
            key={l.key}
            title={`${l.label}: ${LAMP_TEXT[l.lamp]} · ${l.calls}${l.limit ? `/${l.limit}` : ""} lượt hôm nay${l.note ? ` · ${l.note}` : ""}`}
            className="flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-xs"
          >
            <BrandIcon id={l.brand} size={14} />
            <span className="hidden tabular-nums text-muted 2xl:inline">
              {l.calls}
              {l.limit ? `/${l.limit}` : ""}
            </span>
            <Lamp lamp={l.lamp} />
          </span>
        ))}
      </Link>
      {showViews && channelStat && (
        <span className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-border bg-white/[.03] px-2.5 py-1.5 text-xs text-muted xl:flex" title="Tổng lượt xem kênh · cập nhật mỗi phút (YouTube trễ vài phút)">
          <Eye size={13} />
          <AnimatedCount value={channelStat.views} className="text-foreground" />
        </span>
      )}
      {showChannel && (
      <a
        href={channelUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={channel ? `Mở kênh ${channel} trên YouTube` : "Mở kênh YouTube"}
        title={channel ? `Mở kênh ${channel} trên YouTube` : "Mở kênh YouTube (chưa kết nối để tự đăng)"}
        className="hidden size-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted hover:border-danger/50 hover:text-white md:flex"
      >
        <BrandIcon id="youtube" size={14} />
      </a>
      )}
    </div>
  );
}

const fmt = (n: number) => Math.round(n).toLocaleString("vi-VN");
const short = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k`.replace(".", ",") : String(Math.round(n)));

/** Gọn: "497h · 12 sub" + vạch tiến độ giờ xem; mốc và giờ cập nhật nằm ở tooltip. */
function MoneyPill({ chip, compact }: { chip: MoneyChip; compact: boolean }) {
  const { name, hours, goalHours, subs, goalSubs, at } = chip;
  const when = at ? new Date(at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "chưa đồng bộ";
  const title = `${name} · giờ xem 12 tháng ${hours != null ? fmt(hours) : "?"}/${fmt(goalHours)} · sub ${subs != null ? fmt(subs) : "?"}/${fmt(goalSubs)} · cập nhật ${when}`;
  const hourPct = hours != null ? Math.min(100, (hours / goalHours) * 100) : 0;
  return (
    <span title={title} className="relative flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 tabular-nums">
      {compact && <span className="hidden max-w-24 truncate text-muted 2xl:inline">{name}</span>}
      <Hourglass size={12} className="shrink-0 text-gold" aria-hidden="true" />
      <span className="text-foreground">{hours != null ? short(hours) : "—"}<span className="text-muted">h</span></span>
      <Users size={12} className="shrink-0 text-accent-2" aria-hidden="true" />
      <span className="text-foreground">{subs != null ? short(subs) : "—"}</span>
      <span aria-hidden="true" className="absolute inset-x-1.5 -bottom-0.5 h-0.5 overflow-hidden rounded-full bg-white/10">
        <span className="block h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-300" style={{ width: `${hourPct}%` }} />
      </span>
    </span>
  );
}
