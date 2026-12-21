import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { setApprovedAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { WriteButton } from "@/components/write-button";
import { CHAPTER_STATE_CHIPS } from "@/lib/story/constants/chapter-page.constant";
import { ChapterPageState } from "@/lib/story/enums/ChapterPageState.enum";
import { ChapterPrimaryKind } from "@/lib/story/enums/ChapterPrimaryKind.enum";
import type { ChapterMenuItem } from "@/lib/story/enums/ChapterMenuItem.enum";
import type { ChapterPrimaryAction } from "@/lib/story/chapter-page-state";
import { ChapterChip } from "./chapter-chip";
import { ChapterMenu } from "./chapter-menu";
import { HeldSubmitButton } from "./held-submit-button";

/** Kích thước mũi tên chương. */
const ARROW_SIZE = 16;

/** Chương kề trong danh sách. */
interface NeighbourChapter {
  /** Mã chương. */
  id: number;
  /** Số chương. */
  number: number;
}

/** Đầu vào thanh trên. */
interface ChapterTopBarProps {
  /** Mã chương. */
  chapterId: number;
  /** Số chương. */
  number: number;
  /** Mã truyện. */
  seriesId: number;
  /** Tên truyện. */
  seriesTitle: string;
  /** Trạng thái trang. */
  state: ChapterPageState;
  /** Số từ hiện tại. */
  words: number;
  /** Chương liền trước, null ở chương đầu. */
  previous: NeighbourChapter | null;
  /** Chương liền sau, null ở chương cuối. */
  next: NeighbourChapter | null;
  /** Nút chính duy nhất. */
  primary: ChapterPrimaryAction;
  /** Các mục menu ba chấm. */
  menuItems: ChapterMenuItem[];
  /** Video chính của chương, null khi chưa có. */
  videoId: number | null;
}

/**
 * Mũi tên sang chương kề; tắt ở hai đầu.
 * @param props - Chương kề và cờ chỉ mũi tên lùi.
 * @returns Liên kết hoặc ô tắt.
 */
function ChapterArrow({ target, isPrevious }: { target: NeighbourChapter | null; isPrevious: boolean }) {
  const Icon = isPrevious ? ChevronLeft : ChevronRight;

  if (target === null) {
    const edge = isPrevious ? "Chưa có chương trước" : "Chưa có chương sau";

    return <span className="ch-btn icon ghost" aria-disabled="true" aria-label={edge} style={{ opacity: 0.35 }}><Icon size={ARROW_SIZE} aria-hidden="true" /></span>;
  }

  return <Link className="ch-btn icon ghost" href={`/chapters/${target.id}`} aria-label={`Chương ${target.number}`}><Icon size={ARROW_SIZE} aria-hidden="true" /></Link>;
}

/**
 * Nút chính duy nhất theo trạng thái; không có nút khi chương đã duyệt mà chưa có video.
 * @param props - Nút chính và mã chương.
 * @returns Nút chính hoặc null.
 */
function PrimaryAction({ primary, chapterId }: { primary: ChapterPrimaryAction; chapterId: number }) {
  if (primary.kind === ChapterPrimaryKind.None) {
    return null;
  }

  if (primary.kind === ChapterPrimaryKind.Busy) {
    return <span data-primary={primary.kind}><button type="button" className="ch-cta" disabled>{primary.label}</button></span>;
  }

  if (primary.kind === ChapterPrimaryKind.Write) {
    return <span data-primary={primary.kind}><WriteButton chapterId={chapterId} label={primary.label} variant="primary" /></span>;
  }

  if (primary.kind === ChapterPrimaryKind.SaveHeld) {
    return <span data-primary={primary.kind}><HeldSubmitButton label={primary.label} /></span>;
  }

  if (primary.kind === ChapterPrimaryKind.ViewVideo && primary.href) {
    return <span data-primary={primary.kind}><Link className="ch-cta" href={primary.href}>{primary.label}</Link></span>;
  }

  if (primary.disabled) {
    const reasonId = `approve-reason-${chapterId}`;

    return (
      <span data-primary={primary.kind}>
        <button type="button" className="ch-cta" disabled title={primary.reason ?? undefined} aria-describedby={reasonId}>{primary.label}</button>
        <span id={reasonId} className="sr-only">{primary.reason}</span>
      </span>
    );
  }

  return <span data-primary={primary.kind}><ActionForm action={setApprovedAction.bind(null, chapterId, true)} submitLabel={primary.label} variant="primary" /></span>;
}

/**
 * Thanh trên: đường dẫn truyện, chip trạng thái, số từ, mũi tên chương, menu và đúng một nút chính.
 * @param props - Chương, truyện, trạng thái, chương kề, nút chính và mục menu.
 * @returns Thanh trên của trang chương.
 */
export function ChapterTopBar({ chapterId, number, seriesId, seriesTitle, state, words, previous, next, primary, menuItems, videoId }: ChapterTopBarProps) {
  const chip = CHAPTER_STATE_CHIPS[state];
  const unapprove = setApprovedAction.bind(null, chapterId, false);
  const showUnapprove = state === ChapterPageState.Approved;

  return (
    <header className="ch-bar">
      <div className="ch-crumb">
        <Link href={`/series/${seriesId}`} className="t2" title={seriesTitle}>{seriesTitle}</Link>
        <ChevronRight size={ARROW_SIZE} aria-hidden="true" />
        <b className="t1">Chương {number}</b>
      </div>
      <ChapterChip tone={chip.tone} label={chip.label} />
      <span className="t3 hide-m">{words.toLocaleString("vi-VN")} từ</span>
      <span className="ch-grow" />
      <span className="ch-actions hide-m"><ChapterArrow target={previous} isPrevious /><ChapterArrow target={next} isPrevious={false} /></span>
      <span className="ch-actions">
        {showUnapprove && <ActionForm action={unapprove} submitLabel="Bỏ duyệt" variant="secondary" />}
        <ChapterMenu items={menuItems} seriesId={seriesId} videoId={videoId} unapprove={unapprove} />
      </span>
      <PrimaryAction primary={primary} chapterId={chapterId} />
    </header>
  );
}
