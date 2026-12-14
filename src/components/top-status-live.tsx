"use client";

import Link from "next/link";
import { BrandIcon } from "@/components/brand-icons";
import { Lamp } from "@/components/usage-lamp";
import { LAMP_TEXT, type Lamp as LampState } from "@/lib/ai/sources";
import type { I2vStage } from "@/lib/flow/progress";
import { aiStatusSummary, buildLamps, EXHAUSTED_LAMP, type AiStatusSummary, type BrandLamp } from "@/lib/live/lamps";
import { moneyChipText, type MoneyChip } from "@/lib/live/money-text";
import { useLive } from "@/lib/live/store";
import type { LiveStatus } from "@/lib/live/types";

/** Phần trăm vạch tiến độ khi đạt mốc. */
const HOURS_PROGRESS_FULL = 100;

/** Chữ hiển thị theo giai đoạn clip động trên Kaggle. */
const KAGGLE_STAGE_TEXT: Record<I2vStage, string> = { upload: "đang đẩy ảnh", queued: "chờ GPU", running: "đang tạo clip", download: "đang tạo clip", done: "xong" };

type Props = {
  money?: MoneyChip[];
  /** Trạng thái server render lần đầu; SSE tới thì thay bằng bản mới. */
  initial: LiveStatus;
  channel: string | null;
  channelUrl: string;
  /** Xem "Tất cả kênh": không có một kênh YouTube nào để mở → ẩn nút kênh (trước hiện nhầm kênh tu tiên đã ẩn). */
  showChannel?: boolean;
};

/** Phần tương tác của thanh trên cùng: video đang render, tiến độ kiếm tiền, chip AI — cập nhật realtime qua SSE. */
export function TopStatusLive({ initial, channel, channelUrl, showChannel = true, money = [] }: Props) {
  const live = useLive();
  const s = live.status ?? initial;
  const lamps = buildLamps(s);
  const aiSummary = aiStatusSummary(lamps);
  const aiChipTone = aiChipToneOf(aiSummary);
  const aiChipClassName = `chip ${aiChipTone} !hidden shrink-0 lg:!inline-flex`;
  const aiChipLabel = `${aiSummary.text} — xem hạn mức AI`;
  const aiChipTitle = lamps.map(lampTitle).join("\n");
  const aiLamp = aiLampOf(aiSummary);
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
          <Link href="/videos?loc=running" className="chip chip-warn min-w-0 max-w-full">
            <span className="sm:hidden">Chờ dựng {s.queued}</span>
            <span className="hidden sm:inline">{s.queued} video đang chờ dựng</span>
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
        <Link href="/#monetization" aria-label={moneyAriaLabel(money)} className="hidden shrink-0 items-center gap-3 rounded-xl border border-border bg-white/[.03] px-3 py-1.5 text-sm hover:border-accent/40 lg:flex">
          {money.map((m) => <MoneyPill key={m.name} chip={m} showName={money.length > 1} />)}
        </Link>
      )}
      <Link href="/usage" aria-label={aiChipLabel} title={aiChipTitle} className={aiChipClassName}>
        <Lamp lamp={aiLamp} />
        {aiSummary.text}
      </Link>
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

/** Đèn xám của chip AI khi mọi nguồn chưa kết nối. */
const OFFLINE_LAMP: LampState = "off"; // clean-scan-allow: Lamp là union của sources.ts (ngoài phạm vi), không có enum

/** Đèn của chip AI: chưa kết nối → xám, ổn → xanh, có nguồn hết lượt → đỏ. */
function aiLampOf(summary: AiStatusSummary): LampState {
  if (!summary.connected) return OFFLINE_LAMP;

  return summary.ok ? "active" : EXHAUSTED_LAMP;
}

/** Màu chip AI theo tóm tắt. */
function aiChipToneOf(summary: AiStatusSummary): string {
  if (!summary.connected) return "chip-idle";

  return summary.ok ? "chip-ok" : "chip-bad";
}

/** Chi tiết một nguồn AI cho tooltip của chip AI. */
function lampTitle(lamp: BrandLamp): string {
  const limit = lamp.limit ? `/${lamp.limit}` : "";
  const note = lamp.note ? ` · ${lamp.note}` : "";

  return `${lamp.label}: ${LAMP_TEXT[lamp.lamp]} · ${lamp.calls}${limit} lượt hôm nay${note}`;
}

/** Câu "<kênh>: Giờ xem x/y, Sub a/b" của một kênh. */
function moneySentence(chip: MoneyChip): string {
  const text = moneyChipText(chip);

  return `${chip.name}: ${text.hours}, ${text.subs}`;
}

/** Câu đầy đủ cho trình đọc màn hình: tên kênh, giờ xem và sub. */
function moneyAriaLabel(money: MoneyChip[]): string {
  const sentences = money.map(moneySentence);
  const joined = sentences.join(". ");

  return `Tiến độ kiếm tiền. ${joined}`;
}

/** Định dạng giờ cập nhật số liệu kiếm tiền. */
const UPDATED_AT_FORMAT: Intl.DateTimeFormatOptions = { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" };

/** Phần trăm giờ xem đã đạt mốc (0–100); chưa có số thì 0. */
function hoursProgressPercent(chip: MoneyChip): number {
  if (chip.hours === null) return 0;

  const ratio = chip.hours / chip.goalHours;

  return Math.min(HOURS_PROGRESS_FULL, ratio * HOURS_PROGRESS_FULL);
}

/** Tiến độ một kênh: "Giờ xem 529/4.000 · Sub 18/1.000" kèm vạch tiến độ giờ xem; giờ cập nhật nằm ở tooltip. */
function MoneyPill({ chip, showName }: { chip: MoneyChip; showName: boolean }) {
  const text = moneyChipText(chip);
  const updatedAt = chip.at ? new Date(chip.at).toLocaleString("vi-VN", UPDATED_AT_FORMAT) : "chưa đồng bộ";
  const hourPct = hoursProgressPercent(chip);

  return (
    <span title={`${chip.name} · giờ xem 12 tháng · cập nhật ${updatedAt}`} className="relative flex items-center gap-2 pb-1 tabular-nums">
      {showName && <span className="max-w-40 truncate text-muted xl:max-w-56">{chip.name}</span>}
      <span className="text-foreground">{text.hours}</span>
      <span className="text-foreground">{text.subs}</span>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden rounded-full bg-white/10">
        <span className="block h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-300" style={{ width: `${hourPct}%` }} />
      </span>
    </span>
  );
}
