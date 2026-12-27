import Link from "next/link";
import { ChevronDown, ChevronLeft, Download, ExternalLink, History, Loader2, Lock } from "lucide-react";
import { DOWNLOAD_FILE_NAME, STORIES_HREF } from "./constants/workbench.constant";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import type { PrimaryAction, WorkbenchChip } from "./primary-action";

/** Cỡ biểu tượng trên thanh trên, pixel. */
const ICON_SIZE = 16;

/** Đầu đường dẫn trang chương. */
const CHAPTER_PATH_PREFIX = "/chapters/";

/** Chữ lối phụ tới trang chương. */
const CHAPTER_LINK_LABEL = "Sửa chương";

/** Một lối vào của menu Nâng cao. */
export interface WorkbenchMenuLink {
  /** Khoá ổn định của mục. */
  key: string;
  /** Chữ hiển thị. */
  label: string;
  /** Đích mở. */
  href: string;
}

/** Dữ liệu thanh trên của xưởng. */
export interface WorkbenchTopBarProps {
  /** Video đang mở, dùng làm khoá cụm nút (L-0004). */
  videoId: number;
  /** Tên video. */
  title: string;
  /** Dòng phụ: kênh, chương, mã video, lần lưu. */
  subtitle: string;
  /** Chip trạng thái dựng/xuất. */
  chip: WorkbenchChip;
  /** Chữ chip Đã soát hoặc Chưa soát, null khi video không có editor. */
  reviewLabel: string | null;
  /** Nút chính đã chọn. */
  primary: PrimaryAction;
  /** Việc chạy khi bấm nút chính, null khi không bấm được. */
  onPrimary: (() => void) | null;
  /** Một thao tác khác đang chạy. */
  isBusy: boolean;
  /** Hộp Việc ở cột chi tiết đang giữ nút chính nên thanh trên chỉ để lối phụ. */
  isPrimaryInPane?: boolean;
  /** Đường tải bản dài, null khi chưa có bản xuất. */
  downloadHref: string | null;
  /** Lối vào của menu Nâng cao. */
  menuLinks: WorkbenchMenuLink[];
  /** Việc đăng lại YouTube, null khi không có. */
  onRepublish: (() => void) | null;
  /** Việc dựng lại trong menu Nâng cao, null hoặc vắng khi không có. */
  onRerender?: (() => void) | null;
  /** Mở hoặc đóng lịch sử chỉnh sửa, null khi video không có lịch sử. */
  onHistory: (() => void) | null;
  /** Lịch sử chỉnh sửa đang mở. */
  isHistoryOpen: boolean;
}

/**
 * Nút chính dạng liên kết: địa chỉ ngoài (YouTube) mở tab mới.
 *
 * @param props - Đích và chữ trên nút.
 * @returns Liên kết trông như nút chính.
 */
function PrimaryLink({ href, label }: { href: string; label: string }) {
  if (href.startsWith("http")) {
    return <a href={href} target="_blank" rel="noreferrer" data-wb-primary="" className="wb-btn wb-cta">{label}<ExternalLink size={ICON_SIZE} aria-hidden="true" /></a>;
  }

  return <Link href={href} data-wb-primary="" className="wb-btn wb-cta">{label}</Link>;
}

/**
 * Lối phụ tới trang chương khi nút chính đã nằm ở hộp Việc; việc khác thì hộp Việc lo trọn.
 *
 * @param props - Đích của nút trong hộp Việc.
 * @returns Liên kết phụ, hoặc null khi đích không phải trang chương.
 */
function SecondaryChapterLink({ href }: { href: string | null }) {
  if (!href?.startsWith(CHAPTER_PATH_PREFIX)) return null;

  return <Link href={href} className="wb-btn">{CHAPTER_LINK_LABEL}</Link>;
}

/**
 * Nút chính nổi duy nhất của thanh trên.
 *
 * @param props - Nút đã chọn, việc khi bấm và cờ bận.
 * @returns Nút, liên kết, hoặc null khi không có việc; nút khoá mang lý do trong chú thích, lý do đầy đủ hiện ở dải trạng thái.
 */
function PrimaryButton({ videoId, primary, onPrimary, isBusy }: Pick<WorkbenchTopBarProps, "videoId" | "primary" | "onPrimary" | "isBusy">) {
  if (primary.kind === PrimaryActionKind.None) return null;

  const key = `wb-primary-${videoId}`;
  const link = primary.ownerButton?.href ?? null;
  if (link !== null && primary.lockedReason === null) return <PrimaryLink key={key} href={link} label={primary.label} />;

  const isLocked = primary.lockedReason !== null;
  const isDisabled = isLocked || onPrimary === null || isBusy;
  const primaryClick = onPrimary ?? undefined;

  return (
    <button key={key} type="button" data-wb-primary="" disabled={isDisabled} aria-disabled={isDisabled} title={primary.lockedReason ?? undefined} onClick={primaryClick} className={isLocked ? "wb-btn" : "wb-btn wb-cta"}>
      {isBusy && !isLocked && <Loader2 size={ICON_SIZE} className="wb-spin" aria-hidden="true" />}
      {isLocked && <Lock size={ICON_SIZE} aria-hidden="true" />}
      {primary.label}
    </button>
  );
}

/**
 * Thanh trên 48px của xưởng: về Truyện, tên video, chip trạng thái, công cụ và MỘT nút chính.
 *
 * @param props - Dữ liệu thanh trên.
 * @returns Thanh trên.
 */
export function WorkbenchTopBar(props: WorkbenchTopBarProps) {
  const { videoId, title, subtitle, chip, reviewLabel, downloadHref, menuLinks, onRepublish, onHistory, isHistoryOpen } = props;

  return (
    <header className="wb-top">
      <Link href={STORIES_HREF} className="wb-btn wb-ghost" aria-label="Về trang Truyện"><ChevronLeft size={ICON_SIZE} aria-hidden="true" />Truyện</Link>
      <span className="wb-vr" />
      <div className="wb-title"><b>{title}</b><span>{subtitle}</span></div>
      <span className={`wb-chip wb-${chip.tone}`} role="status"><i />{chip.text}</span>
      {reviewLabel && <span className="wb-chip">{reviewLabel}</span>}
      <span className="wb-spacer" />
      {onHistory && (
        <button type="button" className="wb-btn wb-ghost" aria-pressed={isHistoryOpen} onClick={onHistory}><History size={ICON_SIZE} aria-hidden="true" />Lịch sử</button>
      )}
      {downloadHref && (
        <a className="wb-btn wb-icon-btn wb-ghost" href={downloadHref} download={DOWNLOAD_FILE_NAME} title="Tải về bản dài (long.mp4)" aria-label="Tải về bản dài"><Download size={ICON_SIZE} aria-hidden="true" /></a>
      )}
      <details className="wb-menu">
        <summary className="wb-btn">Nâng cao<ChevronDown size={ICON_SIZE} aria-hidden="true" /></summary>
        <div className="wb-menu-list">
          {menuLinks.map((link) => <Link key={`wb-menu-${videoId}-${link.key}`} href={link.href}>{link.label}</Link>)}
          {onRepublish && <button type="button" onClick={onRepublish}>Đăng lại</button>}
          {props.onRerender && <button type="button" onClick={props.onRerender}>Dựng lại từ đầu…</button>}
        </div>
      </details>
      <span className="wb-vr" />
      {props.isPrimaryInPane
        ? <SecondaryChapterLink href={props.primary.ownerButton?.href ?? null} />
        : <PrimaryButton videoId={videoId} primary={props.primary} onPrimary={props.onPrimary} isBusy={props.isBusy} />}
    </header>
  );
}
