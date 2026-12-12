import { CheckCircle2, CircleAlert, Clock3, Loader2, MinusCircle } from "lucide-react";
import type { CardId, CardState } from "@/lib/flow/model";
import type { FlowSummary } from "@/lib/flow/summary";
import { Chip } from "@/components/ui/chip";

const ICON_SIZE = 22;

function StateIcon({ state }: { state: CardState }) {
  if (state === "done") return <CheckCircle2 size={ICON_SIZE} className="shrink-0 text-emerald-300" aria-hidden="true" />;
  if (state === "run") return <Loader2 size={ICON_SIZE} className="shrink-0 animate-spin text-cyan-300" aria-hidden="true" />;
  if (state === "error") return <CircleAlert size={ICON_SIZE} className="shrink-0 text-rose-300" aria-hidden="true" />;
  if (state === "skip") return <MinusCircle size={ICON_SIZE} className="shrink-0 text-zinc-500" aria-hidden="true" />;
  return <Clock3 size={ICON_SIZE} className="shrink-0 text-amber-300" aria-hidden="true" />;
}

function stepTone(state: CardState) {
  if (state === "done") return "ok";
  if (state === "run") return "run";
  if (state === "error") return "bad";
  if (state === "skip") return "idle";
  return "warn";
}

type Props = { steps: FlowSummary["steps"]; selected: CardId; onPick: (id: CardId) => void };

/** Các bước của video thành danh sách dọc trên điện thoại: mỗi bước một dòng chạm được (≥56px), chip trạng thái màu + chữ; bấm để mở chi tiết bước bên dưới. */
export function StepList({ steps, selected, onPick }: Props) {
  return (
    <ol className="divide-y divide-white/[.06] overflow-hidden rounded-xl border border-white/[.06]" aria-label="Các bước">
      {steps.map((step) => (
        <li key={step.id}>
          <button type="button" onClick={() => onPick(step.id)} aria-pressed={step.id === selected}
            className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-base ${step.id === selected ? "bg-white/[.07]" : "active:bg-white/[.05]"}`}>
            <StateIcon state={step.state} />
            <span className="min-w-0 flex-1 truncate font-medium">{step.title}</span>
            <Chip tone={stepTone(step.state)}>{step.label}</Chip>
          </button>
        </li>
      ))}
    </ol>
  );
}
