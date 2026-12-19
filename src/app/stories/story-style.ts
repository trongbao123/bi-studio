import { StageState } from "@/lib/story-flow/enums/StageState.enum";

/** Nút chính màu đặc của bảng Truyện. */
export const PRIMARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-[10px] bg-[var(--btn,#6a45f5)] px-4 text-[14px] font-bold text-white hover:bg-[var(--btn-hover,#7a58f7)]";

/** Nút phụ có viền. */
export const SECONDARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--border-strong,rgba(148,163,255,.24))] bg-[var(--panel-2,#181a28)] px-4 text-[14px] font-semibold text-foreground hover:bg-white/[.06]";

/** Màu ô tô đặc của bước đang dừng theo tình trạng, kèm chữ trắng. */
export const STATE_TILE_CLASS: Record<StageState, string> = {
  [StageState.Todo]: "bg-[var(--btn,#6a45f5)] text-white",
  [StageState.Waiting]: "bg-[var(--btn,#6a45f5)] text-white",
  [StageState.Running]: "bg-[#0e7490] text-white",
  [StageState.Blocked]: "bg-[#e5484d] text-white",
  [StageState.Done]: "bg-[var(--jade,#4fb39a)] text-[#06070b]",
};

/** Cột lưới của bảng: tên chương, sáu bước, nút chính. */
export const BOARD_GRID_CLASS = "md:grid md:grid-cols-[minmax(260px,1.7fr)_repeat(6,minmax(84px,1fr))_210px] md:items-center md:gap-x-2";
