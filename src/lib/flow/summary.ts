import { CARD_ORDER, CARD_STATE_TEXT, type CardId, type CardState, type CardView, type Issue } from "./model";

const PERCENT_SCALE = 100;
const CONTEXT_CARD: CardId = "trends";
const WAITING_STATES: readonly CardState[] = ["wait", "quota", "idle"];
const ISSUE_RANK: Record<Issue["tone"], number> = { error: 0, warn: 1, info: 2 };

export type FlowSummaryTone = "ok" | "run" | "wait" | "bad";
export type FlowSummaryStep = { id: CardId; title: string; state: CardState; label: string };
export type FlowSummary = { headline: string; tone: FlowSummaryTone; steps: FlowSummaryStep[]; issues: Issue[] };

function stepLabel(card: CardView): string {
  if (card.state === "run" && card.progress != null) return `${CARD_STATE_TEXT.run} ${Math.round(card.progress * PERCENT_SCALE)}%`;
  return CARD_STATE_TEXT[card.state];
}

function headlineOf(steps: FlowSummaryStep[]): Pick<FlowSummary, "headline" | "tone"> {
  const failed = steps.find((step) => step.state === "error");
  if (failed) return { headline: `Lỗi ở bước ${failed.title}`, tone: "bad" };
  const running = steps.find((step) => step.state === "run");
  if (running) return { headline: `Đang làm: ${running.title}`, tone: "run" };
  const waiting = steps.find((step) => WAITING_STATES.includes(step.state));
  if (waiting) return { headline: `Đang chờ: ${waiting.title}`, tone: "wait" };
  return { headline: "Đã xong mọi bước", tone: "ok" };
}

/** Tóm tắt flow cho người xem trên điện thoại: một câu trạng thái, danh sách bước theo thứ tự và việc cần xử lý (lỗi trước). */
export function summarizeFlow(cards: Record<CardId, CardView>, issues: Issue[]): FlowSummary {
  const steps = CARD_ORDER.filter((id) => id !== CONTEXT_CARD).map((id) => ({ id, title: cards[id].title, state: cards[id].state, label: stepLabel(cards[id]) }));
  return { ...headlineOf(steps), steps, issues: [...issues].sort((a, b) => ISSUE_RANK[a.tone] - ISSUE_RANK[b.tone]) };
}
