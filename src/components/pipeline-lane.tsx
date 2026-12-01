"use client";

import { BookOpenText, CloudUpload, Image as ImageIcon, Mic, Video } from "lucide-react";
import Link from "next/link";
import { CountUp } from "@/components/count-up";
import { TITLES } from "@/lib/flow/model";
import { useLive } from "@/lib/live/store";

type Counts = { drafts: number; rendering: number; ready: number; scheduled: number; published: number };

type Station = { id: string; label: string; sub: string; icon: typeof Video; href: string; count: number | null; stage: string | null };

/** Trạm đang chạy suy từ tên bước trong dòng tiến độ thật ("Ảnh cảnh 18/30" → trạm Ảnh). */
const STAGE_OF_TITLE: [string, string][] = [
  [TITLES.agent, "write"],
  [TITLES.tts, "voice"],
  [TITLES.images, "images"],
  [TITLES.i2v, "images"],
  [TITLES.video, "render"],
];

function activeStage(live: string | null | undefined): string | null {
  if (!live) return null;
  return STAGE_OF_TITLE.find(([title]) => live.startsWith(title))?.[1] ?? null;
}

/**
 * Đường ống 5 trạm: Viết → Giọng → Ảnh → Dựng → Đăng. Số lấy từ bộ đếm của trang (không thêm truy vấn);
 * trạm đang chạy của video đang dựng lấy từ luồng realtime có sẵn (/api/live).
 */
export function PipelineLane({ counts }: { counts: Counts }) {
  const { status } = useLive();
  const r = status?.rendering ?? null;
  const stage = activeStage(r?.live) ?? (r || counts.rendering ? "render" : null);
  const stations: Station[] = [
    { id: "write", label: "Viết", sub: "chương chờ duyệt", icon: BookOpenText, href: "/series", count: counts.drafts, stage: null },
    { id: "voice", label: "Giọng", sub: "đọc truyện", icon: Mic, href: "/videos?loc=running", count: null, stage: "voice" },
    { id: "images", label: "Ảnh", sub: "vẽ cảnh", icon: ImageIcon, href: "/videos?loc=running", count: null, stage: "images" },
    { id: "render", label: "Dựng", sub: "video đang làm", icon: Video, href: "/videos?loc=running", count: counts.rendering, stage: "render" },
    { id: "upload", label: "Đăng", sub: "chờ đăng / đã lên lịch", icon: CloudUpload, href: "/videos?loc=ready", count: counts.ready + counts.scheduled, stage: null },
  ];
  return (
    <section aria-label="Đường ống sản xuất" className="glass-strong reveal rounded-3xl p-4 sm:p-6" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">Đường ống sản xuất</h2>
        {r ? (
          <span className="chip chip-run">
            Đang ở bước: {r.live ?? "Dựng video"}
          </span>
        ) : (
          <span className="text-xs text-muted">Không có video nào đang chạy</span>
        )}
      </div>
      <ol className="flex items-stretch gap-0 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
        {stations.map((s, i) => {
          const running = Boolean(r) && s.stage === stage;
          const Icon = s.icon;
          return (
            <li key={s.id} className="flex min-w-[132px] flex-1 items-center">
              <Link
                href={s.href}
                className={`group relative flex w-full flex-col items-center gap-2 rounded-2xl border px-3 py-4 text-center transition-colors ${
                  running ? "border-accent-2/50 bg-accent-2/10" : "border-border bg-white/[.025] hover:border-accent/40 hover:bg-white/[.05]"
                }`}
                style={running ? { boxShadow: "0 0 30px rgba(34,211,238,.22)" } : undefined}
              >
                <span className={`relative grid h-11 w-11 place-items-center rounded-xl ${running ? "pulse-ring bg-accent-2/20 text-accent-2" : "bg-white/[.06] text-muted group-hover:text-foreground"}`}>
                  <Icon size={21} strokeWidth={1.7} />
                </span>
                <b className="text-sm">{s.label}</b>
                {s.count != null ? (
                  <span className="display text-2xl">
                    <CountUp value={s.count} />
                  </span>
                ) : (
                  <span className="text-2xl font-extrabold text-muted/40" aria-hidden>
                    ·
                  </span>
                )}
                <span className="text-[11px] leading-tight text-muted">{s.sub}</span>
              </Link>
              {i < stations.length - 1 && (
                <span
                  aria-hidden
                  className={`mx-1 h-0.5 w-5 shrink-0 rounded-full sm:w-8 ${running ? "lane-flow" : ""}`}
                  style={{
                    background: running
                      ? "repeating-linear-gradient(90deg, var(--run) 0 8px, transparent 8px 16px)"
                      : "linear-gradient(90deg, rgba(148,163,255,.25), rgba(148,163,255,.1))",
                    backgroundSize: "24px 100%",
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
