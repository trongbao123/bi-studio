import { StageState } from "@/lib/story-flow/enums/StageState.enum";

/** Nút chính màu đặc của bảng Truyện. */
export const PRIMARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-[var(--ui-r-btn)] bg-[var(--ui-cta)] px-4 text-[15px] font-bold text-[var(--ui-cta-fg)] hover:bg-[var(--ui-cta-hover)]";

/** Nút phụ có viền. */
export const SECONDARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-[var(--ui-r-btn)] border border-[var(--ui-line-strong)] bg-[var(--ui-panel-2)] px-4 text-[15px] font-semibold text-foreground hover:bg-white/[.06]";

/** Màu ô tô đặc của bước đang dừng theo tình trạng, kèm chữ trắng. */
export const STATE_TILE_CLASS: Record<StageState, string> = {
  [StageState.Todo]: "bg-[var(--ui-line-strong)] text-[var(--ui-fg)]",
  [StageState.Waiting]: "bg-[var(--ui-accent)] text-[var(--ui-cta-fg)]",
  [StageState.Running]: "bg-[#0e7490] text-white",
  [StageState.Blocked]: "bg-[#e5484d] text-white",
  [StageState.Done]: "bg-[var(--ui-muted)] text-[var(--ui-bg)]",
};

/** Cột lưới của bảng: tên chương, sáu bước, nút chính. */
export const BOARD_GRID_CLASS = "md:grid md:grid-cols-[minmax(260px,1.7fr)_repeat(6,minmax(84px,1fr))_210px] md:items-center md:gap-x-2";
