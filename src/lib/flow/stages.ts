import { CARD_HEIGHT, CARD_WIDTH, STAGES, type CanvasNodeId, type Orientation, type Pos, type StageId } from "./layout";
import { SUB_DROP, SUB_HEIGHT_H, SUB_INSET, SUB_WIDTH } from "./subnodes";

export type StageRect = { id: StageId; label: string; index: number; x: number; y: number; w: number; h: number };

/** Lề dải quanh các thẻ; phần trên chừa chỗ cho tên giai đoạn. */
const PAD = 28;
const HEADER = 46;
const FOOT = 22;

/**
 * Hộp của từng giai đoạn tính từ vị trí THẬT của các thẻ (kéo thẻ thì dải đi theo khi thả).
 * Dọc: mỗi giai đoạn là một dải ngang rộng bằng cả cây (kể cả cột chip bên phải); ngang: mỗi giai đoạn là một dải đứng cao bằng cả cây (kể cả hàng chip bên dưới).
 */
export function stageRects(pos: Record<CanvasNodeId, Pos>, orientation: Orientation): StageRect[] {
  const all = Object.values(pos);
  const minX = Math.min(...all.map((p) => p.x));
  const maxX = Math.max(...all.map((p) => p.x)) + CARD_WIDTH;
  return STAGES.map((s, index) => {
    const ps = s.cards.map((id) => pos[id]);
    if (orientation === "h") {
      // Dải ôm VỪA thẻ của chính giai đoạn (kể cả hàng chip bên dưới) — trước cao bằng cả cây nên trống nhiều.
      const x0 = Math.min(...ps.map((p) => p.x)) - PAD - 14;
      const x1 = Math.max(...ps.map((p) => p.x)) + CARD_WIDTH + PAD + 14;
      const y0 = Math.min(...ps.map((p) => p.y)) - HEADER;
      const y1 = Math.max(...ps.map((p) => p.y)) + CARD_HEIGHT + SUB_DROP + SUB_HEIGHT_H + FOOT;
      return { id: s.id, label: s.label, index, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    const y0 = Math.min(...ps.map((p) => p.y)) - HEADER;
    const y1 = Math.max(...ps.map((p) => p.y)) + CARD_HEIGHT + FOOT;
    return { id: s.id, label: s.label, index, x: minX - PAD * 2, y: y0, w: maxX - minX + SUB_INSET + SUB_WIDTH + PAD * 3, h: y1 - y0 };
  });
}
