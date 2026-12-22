"use client";

import { Copy, Maximize2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { ActionState } from "@/app/actions";
import { WriteProgressPanel } from "@/components/write-progress-panel";
import { CHAPTER_STAGE_VIEW_LABELS } from "@/lib/story/constants/chapter-page.constant";
import { BookPaper } from "@/lib/story/enums/BookPaper.enum";
import { ChapterProgressNoteKind } from "@/lib/story/enums/ChapterProgressNoteKind.enum";
import type { ChapterProgressNote } from "@/lib/story/chapter-page-state";
import { ChapterPageState } from "@/lib/story/enums/ChapterPageState.enum";
import { ChapterStageView } from "@/lib/story/enums/ChapterStageView.enum";
import type { OutlineFact, ParagraphActStart } from "@/lib/story/chapter-acts";
import { ChapterChip } from "./chapter-chip";
import { ChapterEditForm } from "./chapter-edit-form";
import { useChapterNav } from "./chapter-nav";
import { ChapterReader } from "./chapter-reader";

/** Kích thước biểu tượng trong toolbar. */
const ICON_SIZE = 16;

/** Các chế độ theo thứ tự hiển thị. */
const VIEWS: ChapterStageView[] = [ChapterStageView.Cards, ChapterStageView.Outline, ChapterStageView.Read];

/** Đầu vào cột giữa. */
export interface ChapterStageProps {
  /** Mã chương. */
  chapterId: number;
  /** Trạng thái trang. */
  state: ChapterPageState;
  /** Chế độ mặc định khi chưa có điều hướng chung. */
  defaultView: ChapterStageView;
  /** Được mở form sửa chữ. */
  canEdit: boolean;
  /** Số từ hiện tại. */
  words: number;
  /** Tiêu đề chương. */
  title: string;
  /** Dàn ý chương. */
  outline: string;
  /** Toàn văn chương. */
  content: string;
  /** Tóm tắt dùng làm trí nhớ cho AI. */
  summary: string;
  /** Tên truyện. */
  seriesTitle: string;
  /** Số chương. */
  chapterNumber: number;
  /** Lời hứa của chương, null khi không có. */
  promise: string | null;
  /** Các dòng "Nhãn: giá trị" của dàn ý, không gồm Lời hứa. */
  facts: OutlineFact[];
  /** Đoạn mở đầu từng hồi. */
  actStarts: ParagraphActStart[];
  /** Nhãn ngắn của năm hồi. */
  actNames: string[];
  /** Lưu chương, đã gắn mã chương. */
  saveAction: (state: ActionState, form: FormData) => Promise<ActionState>;
  /** Nội dung chế độ Thẻ. */
  cards: ReactNode;
  /** Nội dung chế độ Dàn ý. */
  outlineTable: ReactNode;
  /** Banner chờ viết lại đặt ở đầu cột giữa, null khi không có. */
  banner: ReactNode;
  /** Trình sửa kịch bản của chương Held, null ngoài trạng thái Held. */
  heldEditor: ReactNode;
  /** Ghi chú về lượt viết gần nhất (lỗi, hoặc xong kèm lý do dưới ngưỡng), null khi không có. */
  note: ChapterProgressNote | null;
  /** Đổi giá trị này (vd thời điểm lưu chương) để form sửa nạp lại nội dung mới. */
  formKey?: string;
}

/** Đầu vào nút copy chữ. */
interface CopyTextButtonProps {
  /** Chữ cần copy. */
  text: string;
}

/**
 * Nút copy toàn văn chương; tắt khi chương rỗng.
 * @param props - Chữ cần copy.
 * @returns Nút copy.
 */
function CopyTextButton({ text }: CopyTextButtonProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button type="button" className="ch-btn ghost" disabled={text === ""} onClick={copy}>
      <Copy size={ICON_SIZE} aria-hidden="true" /><span className="lbl">{copied ? "Đã copy" : "Copy chữ"}</span>
    </button>
  );
}

/**
 * Cột giữa: toolbar (3 chế độ, Sửa chữ, giấy, tập trung, số từ, copy) và nội dung theo chế độ.
 * Chỉ chế độ đang mở được dựng; chế độ Đọc là quyển sách phân trang.
 * @param props - Chương, nội dung, dàn ý đã tách, các khối server và hành động lưu.
 * @returns Cột giữa của trang chương.
 */
export function ChapterStage(props: ChapterStageProps) {
  const nav = useChapterNav();
  const router = useRouter();
  const [paper, setPaper] = useState(BookPaper.Dark);
  const [stripVisible, setStripVisible] = useState(false);
  const view = nav.view ?? props.defaultView;
  const writing = props.state === ChapterPageState.Writing;
  const held = props.state === ChapterPageState.Held;
  const editing = nav.editing && props.canEdit;
  const hasContent = props.content.trim() !== "";
  const isBook = view === ChapterStageView.Read && !editing && !held && hasContent;
  const stopped = props.state === ChapterPageState.Error;

  const [editEverOpened, setEditEverOpened] = useState(false);
  if (editing && !editEverOpened) {
    setEditEverOpened(true);
  }

  const body = renderBody({ props, view, heldMounted: held, editMounted: editEverOpened, editing, held, hasContent, writing, stopped, paper, focus: nav.focus, stripVisible, onCancelEdit: () => nav.setEditing(false) });

  return (
    <>
      <div className="ch-toolbar">
        <span className="ch-seg" role="group" aria-label="Chế độ xem">
          {VIEWS.map((entry) => <button key={`view-${props.chapterId}-${entry}`} type="button" aria-pressed={view === entry && !editing} onClick={() => { nav.setView(entry); nav.setEditing(false); }}>{CHAPTER_STAGE_VIEW_LABELS[entry]}</button>)}
        </span>
        {props.canEdit && (
          <button type="button" className={`ch-btn ${editing ? "" : "ghost"}`} aria-pressed={editing} onClick={() => nav.setEditing(!editing)}>
            <Pencil size={ICON_SIZE} aria-hidden="true" /><span className="lbl">Sửa chữ</span>
          </button>
        )}
        <span className="ch-grow" />
        {isBook && (
          <>
            <span className="ch-seg" role="group" aria-label="Màu giấy">
              <button type="button" aria-label="Giấy tối" aria-pressed={paper === BookPaper.Dark} onClick={() => setPaper(BookPaper.Dark)}><span className="lbl">Giấy </span>tối</button>
              <button type="button" aria-label="Giấy kem" aria-pressed={paper === BookPaper.Cream} onClick={() => setPaper(BookPaper.Cream)}><span className="lbl">Giấy </span>kem</button>
            </span>
            <button type="button" className="ch-btn ghost" aria-label="Tập trung" aria-pressed={nav.focus} title="Ẩn hai cột bên để đọc rộng hơn" onClick={() => nav.setFocus(!nav.focus)}><Maximize2 size={ICON_SIZE} aria-hidden="true" /><span className="lbl">Tập trung</span></button>
          </>
        )}
        <span className="t2"><b>{props.words.toLocaleString("vi-VN")}</b> <span className="t3">từ{writing ? " (đang tăng)" : ""}</span></span>
        <CopyTextButton text={props.content} />
      </div>
      <div className="ch-body">
        {props.banner}
        <WriteProgressPanel chapterId={props.chapterId} onSettled={() => router.refresh()} onVisibleChange={setStripVisible} runningOnly />
        {props.note && <ProgressNote note={props.note} />}
        {body}
      </div>
    </>
  );
}

/**
 * Ghi chú lượt viết gần nhất: lỗi (role=alert) hoặc xong kèm lý do để chủ kênh cân nhắc trước khi duyệt (role=status).
 * @param props - Ghi chú.
 * @returns Dải ghi chú.
 */
function ProgressNote({ note }: { note: ChapterProgressNote }) {
  const failed = note.kind === ChapterProgressNoteKind.Failed;
  const title = failed ? "Lượt viết gần nhất dừng vì lỗi" : "Viết xong nhưng chưa đạt cổng, chờ bạn quyết định";

  return (
    <div className={`ch-strip ${failed ? "bad" : "run"}`} role={failed ? "alert" : "status"}>
      <ChapterChip tone={failed ? "bad" : "warn"} label={failed ? "Viết lỗi" : "Cần xem"} />
      <b className="t2">{title}</b>
      <span className="t2" style={{ color: failed ? "var(--bad)" : "var(--warn)" }}>{note.reason}</span>
    </div>
  );
}

/** Dữ kiện dựng thân cột giữa. */
interface BodyFacts {
  /** Đầu vào của cột giữa. */
  props: ChapterStageProps;
  /** Chế độ đang mở. */
  view: ChapterStageView;
  /** Đang mở form sửa chữ. */
  editing: boolean;
  /** Chương ở trạng thái Held. */
  held: boolean;
  /** Chương đã có chữ. */
  hasContent: boolean;
  /** AI đang viết. */
  writing: boolean;
  /** Lượt viết dừng giữa chừng. */
  stopped: boolean;
  /** Màu giấy. */
  paper: BookPaper;
  /** Đang ở chế độ tập trung. */
  focus: boolean;
  /** Thẻ tiến độ đang hiện phía trên sách. */
  stripVisible: boolean;
  /** Đóng form sửa chữ. */
  onCancelEdit: () => void;
  /** Editor Held đã từng được dựng và phải giữ nguyên (chỉ ẩn) khi đổi chế độ. */
  heldMounted: boolean;
  /** Form sửa chữ đã từng mở và phải giữ nguyên (chỉ ẩn) khi đổi chế độ. */
  editMounted: boolean;
}

/**
 * Thân cột giữa theo chế độ: form sửa, thẻ, bảng dàn ý, editor Held hoặc quyển sách.
 * @param facts - Chế độ, trạng thái và đầu vào.
 * @returns Nội dung thân.
 */
function renderBody(facts: BodyFacts): ReactNode {
  const { props, view, editing } = facts;
  const showHeld = facts.held && view === ChapterStageView.Read && !editing;
  const showReader = !editing && !facts.held && view === ChapterStageView.Read && facts.hasContent;
  const showEmpty = !editing && !facts.held && view === ChapterStageView.Read && !facts.hasContent;

  return (
    <>
      {facts.heldMounted && <div key={`held-${props.chapterId}`} hidden={!showHeld} className="ch-page" style={{ maxWidth: 760 }}>{props.heldEditor}</div>}
      {facts.editMounted && (
        <div key={`edit-${props.chapterId}`} hidden={!editing}>
          <ChapterEditForm key={`edit-form-${props.chapterId}-${props.formKey ?? ""}`} action={props.saveAction} title={props.title} outline={props.outline} content={props.content} summary={props.summary} onCancel={facts.onCancelEdit} />
        </div>
      )}
      {!editing && view === ChapterStageView.Cards && <div key={`view-cards-${props.chapterId}`}>{props.cards}</div>}
      {!editing && view === ChapterStageView.Outline && <div key={`view-outline-${props.chapterId}`}>{props.outlineTable}</div>}
      {showEmpty && <div key={`view-empty-${props.chapterId}`} className="ch-wide"><div className="ch-empty"><b className="t1">Chưa viết</b><span className="t2">Bấm “Viết chương” ở thanh trên để bắt đầu.</span></div></div>}
      {showReader && (
        <ChapterReader
          key={`view-read-${props.chapterId}`} content={props.content} title={props.title} seriesTitle={props.seriesTitle} chapterNumber={props.chapterNumber}
          promise={props.promise} facts={props.facts} actStarts={props.actStarts} actNames={props.actNames} paper={facts.paper} writing={facts.writing} stopped={facts.stopped} layoutKey={`${facts.focus}-${facts.stripVisible}`}
        />
      )}
    </>
  );
}
