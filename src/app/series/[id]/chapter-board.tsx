import Link from "next/link";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { WriteButton } from "@/components/write-button";
import type { Chapter } from "@/db/schema";
import type { ChapterStep } from "@/lib/story/chapter-step";
import { BUCKET_STYLE } from "@/app/stories/constants/stories.constant";
import type { ProgressBucket } from "@/app/stories/enums/ProgressBucket.enum";

/** Một chương kèm bước, điểm và cột Kanban đã tính. */
export interface BoardChapter {
  /** Chương. */
  chapter: Pick<Chapter, "id" | "number" | "title" | "status">;
  /** Bước hiện tại và nút. */
  step: ChapterStep;
  /** Điểm kịch bản, null khi chưa chấm. */
  score: number | null;
  /** Nhãn và màu của điểm. */
  verdict: { label: string; tone: ChipTone } | null;
  /** Cột Kanban. */
  bucket: ProgressBucket;
  /** Chương chưa có video và còn ở dàn ý nên có nút Viết. */
  canWrite: boolean;
}

/** Cột Kanban theo thứ tự luồng việc, từ dàn ý tới đã đăng. */
const KANBAN_COLUMNS = BUCKET_STYLE.slice().reverse();

/**
 * Nút việc kế tiếp của chương.
 * @param props - chương
 * @returns nút Viết, nút theo bước hoặc null
 */
function ChapterAction(props: { item: BoardChapter }) {
  const { item } = props;
  if (item.canWrite) {
    return <WriteButton chapterId={item.chapter.id} label="Viết" />;
  }

  return item.step.href ? <Link href={item.step.href} className="btn-secondary inline-flex items-center justify-center">{item.step.cta}</Link> : null;
}

/**
 * Chip điểm kịch bản kèm nhãn.
 * @param props - điểm và nhãn
 * @returns chữ điểm hoặc null
 */
function ScoreLabel(props: { item: BoardChapter }) {
  const { score, verdict } = props.item;
  if (score === null) {
    return null;
  }

  return <span className="text-[13.5px]"><span className="font-semibold tabular-nums">{Math.round(score)}</span> Doctor {verdict && <Chip tone={verdict.tone}>{verdict.label}</Chip>}</span>;
}

/**
 * Kanban 5 cột một hàng trên màn rộng.
 * @param props - các chương đã lọc
 * @returns lưới cột
 */
export function KanbanView(props: { items: BoardChapter[] }) {
  const byColumn = Map.groupBy(props.items, (item) => item.bucket);

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      {KANBAN_COLUMNS.map((column) => {
        const columnItems = byColumn.get(column.bucket) ?? [];

        return (
          <section key={column.bucket} aria-label={column.label} className="space-y-3">
            <h3 className="flex items-center gap-2 text-[15px] font-bold"><span className="size-2.5 rounded-sm" style={{ background: column.color }} />{column.label} <span className="font-normal text-muted tabular-nums">{columnItems.length}</span></h3>
            <ul className="space-y-3">
              {columnItems.map((item) => (
                <li key={item.chapter.id} className="space-y-2 rounded-[var(--r-box,12px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)] p-3">
                  <div className="flex items-center justify-between text-[13.5px] text-muted"><span className="tabular-nums">Ch.{item.chapter.number}</span><ScoreLabel item={item} /></div>
                  <Link href={`/chapters/${item.chapter.id}`} className="line-clamp-3 min-h-11 text-[15px] font-semibold leading-snug hover:text-accent-2">{item.chapter.title}</Link>
                  <Chip tone={item.step.tone}>{item.step.label}</Chip>
                  <span className="flex [&_a]:min-h-11 [&_button]:min-h-11 [&_a]:w-full [&_button]:w-full [&_a]:!text-[15px] [&_button]:!text-[15px]"><ChapterAction item={item} /></span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/**
 * Bảng chương: mỗi chương một hàng.
 * @param props - các chương đã lọc
 * @returns danh sách hàng
 */
export function TableView(props: { items: BoardChapter[] }) {
  return (
    <ul className="divide-y divide-[var(--line,#232835)] rounded-[var(--r-card,16px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)]">
      {props.items.map((item) => (
        <li key={item.chapter.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <span className="w-12 text-[15px] tabular-nums text-muted">Ch.{item.chapter.number}</span>
          <Link href={`/chapters/${item.chapter.id}`} className="min-w-0 flex-1 truncate text-[15px] font-semibold hover:text-accent-2">{item.chapter.title}</Link>
          <Chip tone={item.step.tone}>{item.step.label}</Chip>
          <ScoreLabel item={item} />
          <span className="flex min-w-32 [&_a]:min-h-11 [&_button]:min-h-11 [&_a]:w-full [&_button]:w-full [&_a]:!text-[15px] [&_button]:!text-[15px]"><ChapterAction item={item} /></span>
        </li>
      ))}
    </ul>
  );
}
