import { CheckCircle2, ChevronRight, CircleAlert, Clock3, Loader2, MinusCircle } from "lucide-react";
import type { CardId, CardState } from "@/lib/flow/model";
import { summarizeFlow, type FlowSummary, type FlowSummaryTone } from "@/lib/flow/summary";

const ICON_SIZE = 22;
const CHEVRON_SIZE = 18;

const TONE_BOX: Record<FlowSummaryTone, string> = {
  ok: "border-emerald-400/35 bg-emerald-400/[.07]",
  run: "border-cyan-400/35 bg-cyan-400/[.07]",
  wait: "border-amber-400/35 bg-amber-400/[.06]",
  bad: "border-rose-400/45 bg-rose-500/10",
};

function StateIcon({ state }: { state: CardState }) {
  if (state === "done") return <CheckCircle2 size={ICON_SIZE} className="shrink-0 text-emerald-300" aria-hidden="true" />;
  if (state === "run") return <Loader2 size={ICON_SIZE} className="shrink-0 animate-spin text-cyan-300" aria-hidden="true" />;
  if (state === "error") return <CircleAlert size={ICON_SIZE} className="shrink-0 text-rose-300" aria-hidden="true" />;
  if (state === "skip") return <MinusCircle size={ICON_SIZE} className="shrink-0 text-zinc-500" aria-hidden="true" />;
  return <Clock3 size={ICON_SIZE} className="shrink-0 text-amber-300" aria-hidden="true" />;
}

type Props = { summary: ReturnType<typeof summarizeFlow>; selected: CardId; onPick: (id: CardId) => void };

/** Tóm tắt thay sơ đồ node trên điện thoại: một câu "video đang ở đâu", việc cần xử lý, rồi từng bước là một dòng chạm được (≥48px) mở chi tiết bên dưới. */
export function MobileSummary({ summary, selected, onPick }: Props) {
  return (
    <section aria-label="Tóm tắt tiến trình" className="space-y-4 px-4 py-4 lg:hidden">
      <Headline summary={summary} />
      {summary.issues.length > 0 && (
        <ul className="space-y-2" aria-label="Việc cần xử lý">
          {summary.issues.map((issue) => (
            <li key={issue.text}>
              <button type="button" onClick={() => onPick(issue.card)} className="flex min-h-12 w-full items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-400/[.07] px-4 py-3 text-left text-base">
                <span className="line-clamp-3 min-w-0 flex-1">{issue.text}</span>
                <ChevronRight size={CHEVRON_SIZE} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ol className="glass divide-y divide-white/[.06] overflow-hidden rounded-2xl" aria-label="Các bước">
        {summary.steps.map((step) => (
          <li key={step.id}>
            <button type="button" onClick={() => onPick(step.id)} aria-pressed={step.id === selected}
              className={`flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-base ${step.id === selected ? "bg-white/[.07]" : "active:bg-white/[.05]"}`}>
              <StateIcon state={step.state} />
              <span className="min-w-0 flex-1 truncate font-medium">{step.title}</span>
              <span className={`shrink-0 text-sm ${step.state === "error" ? "font-semibold text-rose-300" : "text-muted"}`}>{step.label}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Headline({ summary }: { summary: FlowSummary }) {
  return (
    <div role="status" className={`rounded-2xl border px-4 py-4 ${TONE_BOX[summary.tone]}`}>
      <p className="text-sm text-muted">Video đang ở</p>
      <p className="text-2xl font-bold leading-snug">{summary.headline}</p>
    </div>
  );
}
