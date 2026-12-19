import { Check } from "lucide-react";
import Link from "next/link";
import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { STAGE_LABELS, STORY_STAGES } from "@/lib/story-flow/flow";
import { CHECK_ICON_SIZE, CHECK_STROKE_WIDTH, MACHINE_WORKING_LABEL, WORD_COUNT_FORMAT } from "./constants/stories.constant";
import { StepKind } from "./enums/StepKind.enum";
import { describeRowDeadline } from "./story-board-view";
import { BOARD_GRID_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, STATE_TILE_CLASS } from "./story-style";

/** Hình tròn của bước đã xong và chưa tới. */
const STEP_DOT_CLASS = "grid size-6 place-items-center rounded-full";

/** Đường nối giữa các bước. */
const STEP_LINE_CLASS = "absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2";

/** Chữ lý do và hạn dưới tên chương. */
const REASON_CLASS = "text-[14px] font-semibold";

/** Màu chữ cảnh báo đỏ. */
const ALERT_TEXT_CLASS = "text-[#ff6b6b]";

/** Thuộc tính một hàng chương. */
interface StoryBoardRowProps {
  /** Hàng dữ liệu. */
  row: StoryRow;
  /** Bây giờ, để ghi hạn. */
  now: Date;
}

/**
 * Loại ô của một bước trên hàng.
 * @param row - hàng bảng
 * @param stageIndex - vị trí bước trong sáu bước
 * @returns loại ô
 */
function stepKindOf(row: StoryRow, stageIndex: number): StepKind {
  const stage = STORY_STAGES[stageIndex];
  if (row.flow.doneStages.includes(stage)) {
    return StepKind.Done;
  }

  return stage === row.flow.stage ? StepKind.Current : StepKind.Upcoming;
}

/**
 * Ô một bước: tích xanh, ô tô đặc có chữ, hoặc chấm rỗng; kèm đường nối.
 * @param props - hàng và vị trí bước
 * @returns ô bước
 */
function StepCell(props: { row: StoryRow; stageIndex: number }) {
  const { row, stageIndex } = props;
  const kind = stepKindOf(row, stageIndex);
  const lineColor = kind === StepKind.Done ? "bg-[var(--jade,#4fb39a)]" : "bg-[var(--border-strong,rgba(148,163,255,.24))]";
  const tileClass = STATE_TILE_CLASS[row.flow.state];

  return (
    <div className="relative hidden h-11 items-center justify-center md:flex">
      <span aria-hidden="true" className={`${STEP_LINE_CLASS} ${lineColor}`} />
      {kind === StepKind.Done && (
        <span className={`${STEP_DOT_CLASS} relative bg-[var(--jade,#4fb39a)] text-[#06070b]`} role="img" aria-label="Đã xong">
          <Check size={CHECK_ICON_SIZE} strokeWidth={CHECK_STROKE_WIDTH} aria-hidden="true" />
        </span>
      )}
      {kind === StepKind.Current && <span className={`relative rounded-lg px-3 py-1 text-[14px] font-bold whitespace-nowrap ${tileClass}`}>{row.flow.stateLabel}</span>}
      {kind === StepKind.Upcoming && (
        <span className={`${STEP_DOT_CLASS} relative border-2 border-[var(--border-strong,rgba(148,163,255,.4))] bg-[var(--panel,#12141f)]`} role="img" aria-label="Chưa tới" />
      )}
    </div>
  );
}

/**
 * Nút chính cuối hàng; máy đang làm thì chỉ là chữ, không bấm được.
 * @param props - hàng
 * @returns nút hoặc chữ
 */
function RowAction(props: { row: StoryRow }) {
  const { action, urgency } = props.row.flow;
  if (!action) {
    return <span className="block text-center text-[14px] text-muted">{MACHINE_WORKING_LABEL}</span>;
  }

  const buttonClass = urgency === Urgency.Done ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS;

  return <Link href={action.href} className={`${buttonClass} w-full`}>{action.label}</Link>;
}

/**
 * Tên chương, kênh · số từ, lý do một dòng, hạn (đỏ khi quá hẹn).
 * @param props - hàng
 * @returns ô tên chương
 */
function ChapterCell(props: StoryBoardRowProps) {
  const { row } = props;
  const deadline = describeRowDeadline(row.flow, props.now);
  const wordsText = row.words > 0 ? `${WORD_COUNT_FORMAT.format(row.words)} từ` : "dàn ý";
  const reasonColor = row.flow.state === StageState.Blocked ? ALERT_TEXT_CLASS : "text-foreground";
  const deadlineColor = deadline?.isOverdue ? ALERT_TEXT_CLASS : "text-foreground";

  return (
    <div className="min-w-0 md:py-3 md:pr-3">
      <Link href={`/chapters/${row.chapterId}`} className="line-clamp-2 text-[16px] leading-snug font-bold hover:underline">
        {`Chương ${row.chapterNo}: ${row.title}`}
      </Link>
      <p className="text-[14px] text-muted">{row.channelLabel} · <span className="tabular-nums">{wordsText}</span></p>
      <p className={`${REASON_CLASS} ${reasonColor}`}>{row.flow.reason}</p>
      {deadline && <p className={`${REASON_CLASS} tabular-nums ${deadlineColor}`}>{deadline.text}</p>}
    </div>
  );
}

/**
 * Dải sáu chấm gọn cho điện thoại, kèm tên bước đang dừng.
 * @param props - hàng
 * @returns dải bước gọn
 */
function CompactSteps(props: { row: StoryRow }) {
  const { row } = props;
  const stageIndexes = STORY_STAGES.map((_stage, index) => index);
  const currentIndex = STORY_STAGES.indexOf(row.flow.stage);
  const tileClass = STATE_TILE_CLASS[row.flow.state];

  return (
    <div className="flex items-center gap-2 md:hidden">
      <div className="flex items-center gap-1.5" role="img" aria-label={`Bước ${currentIndex + 1} trên ${STORY_STAGES.length}`}>
        {stageIndexes.map((stageIndex) => <CompactDot key={stageIndex} kind={stepKindOf(row, stageIndex)} tileClass={tileClass} />)}
      </div>
      <span className="min-w-0 text-[14px] font-semibold">{`${currentIndex + 1}. ${STAGE_LABELS[row.flow.stage]} · ${row.flow.stateLabel}`}</span>
    </div>
  );
}

/**
 * Một chấm của dải gọn.
 * @param props - loại ô và màu ô đang dừng
 * @returns chấm
 */
function CompactDot(props: { kind: StepKind; tileClass: string }) {
  const { kind, tileClass } = props;
  const dotClass: Record<StepKind, string> = {
    [StepKind.Done]: "bg-[var(--jade,#4fb39a)]",
    [StepKind.Current]: tileClass,
    [StepKind.Upcoming]: "border-2 border-[var(--border-strong,rgba(148,163,255,.4))]",
  };

  return <span aria-hidden="true" className={`size-3 rounded-full ${dotClass[kind]}`} />;
}

/**
 * Một hàng chương: tên, sáu ô bước, nút chính; dưới 768px xếp dọc.
 * @param props - hàng
 * @returns hàng bảng
 */
export function StoryBoardRow(props: StoryBoardRowProps) {
  const { row, now } = props;
  const stageIndexes = STORY_STAGES.map((_stage, index) => index);
  const accent = row.flow.urgency === Urgency.Urgent ? "border-l-[#e5484d]" : "border-l-transparent";

  return (
    <li className={`${BOARD_GRID_CLASS} flex flex-col gap-3 border-t border-l-4 border-border p-4 md:pl-4 md:py-0 md:pr-0 ${accent}`}>
      <ChapterCell row={row} now={now} />
      <CompactSteps row={row} />
      {stageIndexes.map((stageIndex) => <StepCell key={stageIndex} row={row} stageIndex={stageIndex} />)}
      <div className="md:pr-4"><RowAction row={row} /></div>
    </li>
  );
}
