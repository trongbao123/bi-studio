"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { countBlockWords, groupBlocksByAct, type BlockGroup, type HeldBlock } from "./held-blocks";

/** Cỡ biểu tượng gập/mở hồi. */
const CHEVRON_SIZE = 16;

/** Số ký tự trích đầu hồi khi hồi đang gập. */
const EXCERPT_CHARS = 90;

/** Tiền tố mã DOM của khối, dùng để cuộn tới và trả tiêu điểm. */
export const BLOCK_DOM_PREFIX = "held-block-";

/** Tiền tố mã DOM của hồi. */
const ACT_DOM_PREFIX = "held-act-";

/** Chữ gợi ý phím khi đang sửa một khối. */
const KEY_HINT_DONE = "xong khối này";

/** Chữ gợi ý phím chuyển khối. */
const KEY_HINT_NEXT = "sang khối kế";

/** Thuộc tính trình sửa kịch bản theo khối. */
export interface NotebookEditorProps {
  /** Các khối hiện tại (có thể đã sửa). */
  blocks: readonly HeldBlock[];
  /** Các khối lúc mở trình sửa, để đánh dấu khối đã sửa. */
  originalBlocks: readonly HeldBlock[];
  /** Số hồi của từng khối; rỗng khi không có dữ liệu hồi. */
  blockActs: readonly number[];
  /** Nhãn hồi, phần tử đầu là hồi 1. */
  actLabels: readonly string[];
  /** Vị trí các khối có cảnh báo. */
  warningBlocks: readonly number[];
  /** Các hồi đang mở. */
  openActs: readonly number[];
  /** Khối đang sửa, null khi không sửa khối nào. */
  editingIndex: number | null;
  /** Đang lưu: khoá mọi khối. */
  isLocked: boolean;
  /** Gập hoặc mở một hồi. */
  onToggleAct: (act: number) => void;
  /** Mở tất cả hồi. */
  onOpenAll: () => void;
  /** Gập tất cả hồi. */
  onCloseAll: () => void;
  /** Vào sửa một khối. */
  onEdit: (index: number) => void;
  /** Thoát chế độ sửa. */
  onStopEdit: () => void;
  /** Đổi chữ của một khối. */
  onChangeBlock: (index: number, text: string) => void;
  /** Chuyển sang khối kế (+1) hoặc khối trước (-1) khi đang sửa. */
  onMove: (delta: number) => void;
}

/** Thuộc tính một nhóm hồi: dữ liệu chung và các dấu của hồi. */
interface ActViewProps {
  /** Hồi cần hiện. */
  group: BlockGroup;
  /** Hồi đang mở. */
  isOpen: boolean;
  /** Chỉ có một hồi nên không hiện đầu hồi. */
  isSingle: boolean;
  /** Hồi có khối cảnh báo. */
  hasWarning: boolean;
  /** Hồi có khối đã sửa. */
  hasEdit: boolean;
  /** Dữ liệu và việc của cả trình sửa. */
  editor: NotebookEditorProps;
}

/**
 * Số hồi của từng khối; không có dữ liệu hồi khớp thì cả kịch bản là hồi 1.
 * @param blocks - Các khối.
 * @param blockActs - Số hồi từng khối từ trang.
 * @returns Số hồi từng khối.
 */
function actsOf(blocks: readonly HeldBlock[], blockActs: readonly number[]): number[] {
  if (blockActs.length === blocks.length) {
    return [...blockActs];
  }

  return blocks.map(() => 1);
}

/**
 * Tổng số từ của các khối trong một hồi.
 * @param group - Hồi.
 * @param blocks - Các khối.
 * @returns Số từ.
 */
function groupWords(group: BlockGroup, blocks: readonly HeldBlock[]): number {
  return group.blockIndexes.reduce((sum, index) => sum + countBlockWords(blocks[index].text), 0);
}

/**
 * Trích đầu hồi, gọn một dòng.
 * @param group - Hồi.
 * @param blocks - Các khối.
 * @returns Chữ trích.
 */
function groupExcerpt(group: BlockGroup, blocks: readonly HeldBlock[]): string {
  const text = blocks[group.blockIndexes[0]].text.replace(/\s+/gu, " ");
  if (text.length <= EXCERPT_CHARS) {
    return text;
  }

  const cut = text.slice(0, EXCERPT_CHARS).trimEnd();

  return `${cut}…`;
}

/**
 * Ô sửa một khối: tự dãn theo chữ, Esc thoát, Tab sang khối kế (Shift+Tab khối trước).
 * @param props - Vị trí khối, chữ và các việc đổi chữ, thoát, chuyển khối
 * @returns Ô sửa không thanh cuộn
 */
function BlockField(props: { index: number; text: string; onChange: (index: number, text: string) => void; onStop: () => void; onMove: (delta: number) => void }) {
  const { index, text, onChange, onStop, onMove } = props;
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = field.current;
    if (!element) {
      return;
    }

    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [text]);

  useEffect(() => {
    const element = field.current;
    if (element) {
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
    }
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onStop();

      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      const delta = event.shiftKey ? -1 : 1;
      onMove(delta);
    }
  };

  return <textarea className="ch-nb-field" ref={field} value={text} rows={1} aria-label={`Khối ${index + 1}`} onChange={(event) => onChange(index, event.target.value)} onKeyDown={onKeyDown} />;
}

/**
 * Một khối ở chế độ đọc: bấm hoặc Enter để sửa; khi đang lưu thì chỉ là chữ.
 * @param props - Vị trí, chữ, dấu cảnh báo/đã sửa, cờ khoá và việc vào sửa
 * @returns Khối chữ
 */
function ReadBlock(props: { index: number; text: string; isWarning: boolean; isEdited: boolean; isLocked: boolean; onEdit: (index: number) => void }) {
  const { index, text, isWarning, isEdited, isLocked, onEdit } = props;
  const domId = `${BLOCK_DOM_PREFIX}${index}`;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onEdit(index);
    }
  };

  if (isLocked) {
    return <div id={domId} className="ch-nb-block" data-warning={isWarning} data-edited={isEdited}>{text}</div>;
  }

  return (
    <div id={domId} className="ch-nb-block" role="button" tabIndex={0} data-warning={isWarning} data-edited={isEdited} onClick={() => onEdit(index)} onKeyDown={onKeyDown}>
      {text}
    </div>
  );
}

/**
 * Các khối của một hồi: khối đang sửa là ô sửa, còn lại là chữ đọc.
 * @param props - Hồi và dữ liệu của trình sửa
 * @returns Danh sách khối
 */
function GroupBlocks({ group, editor }: { group: BlockGroup; editor: NotebookEditorProps }) {
  const { blocks, originalBlocks, warningBlocks, editingIndex, isLocked } = editor;

  return (
    <div id={`${ACT_DOM_PREFIX}${group.act}-blocks`} className="ch-nb-group">
      {group.blockIndexes.map((index) => {
        const isWarning = warningBlocks.includes(index);
        const isEdited = blocks[index].text !== originalBlocks[index]?.text;
        if (editingIndex !== index) {
          return <ReadBlock key={`block-${index}`} index={index} text={blocks[index].text} isWarning={isWarning} isEdited={isEdited} isLocked={isLocked} onEdit={editor.onEdit} />;
        }

        return (
          <div key={`block-${index}`} id={`${BLOCK_DOM_PREFIX}${index}`} className="ch-nb-block" data-editing="true" data-warning={isWarning}>
            <BlockField index={index} text={blocks[index].text} onChange={editor.onChangeBlock} onStop={editor.onStopEdit} onMove={editor.onMove} />
            <p className="ch-nb-keys"><kbd>Esc</kbd> {KEY_HINT_DONE} <kbd>Tab</kbd> {KEY_HINT_NEXT}</p>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Một hồi: đầu hồi gập/mở (tên, số từ, trích đầu, dấu) rồi các khối khi đang mở.
 * @param props - Hồi, trạng thái mở, dấu và dữ liệu của trình sửa
 * @returns Phần một hồi
 */
function ActView({ group, isOpen, isSingle, hasWarning, hasEdit, editor }: ActViewProps) {
  const words = groupWords(group, editor.blocks);
  const heading = `Hồi ${group.act} · ${group.label}`;

  return (
    <section id={`${ACT_DOM_PREFIX}${group.act}`} className="ch-nb-act" data-open={isOpen}>
      {!isSingle && (
        <button type="button" className="ch-nb-act-head" aria-expanded={isOpen} aria-controls={`${ACT_DOM_PREFIX}${group.act}-blocks`} onClick={() => editor.onToggleAct(group.act)}>
          <ChevronDown size={CHEVRON_SIZE} aria-hidden="true" />
          <b>{heading}</b>
          <span className="ch-nb-words">{`${words} từ`}</span>
          {!isOpen && <span className="ch-nb-excerpt">{groupExcerpt(group, editor.blocks)}</span>}
          {hasWarning && <i className="ch-nb-mark" data-kind="warning" title="Có cảnh báo" />}
          {hasEdit && <i className="ch-nb-mark" data-kind="edited" title="Có khối đã sửa" />}
        </button>
      )}
      {isOpen && <GroupBlocks group={group} editor={editor} />}
    </section>
  );
}

/**
 * Mục lục hồi dính bên trái: Mở tất cả, Gập tất cả và từng hồi kèm dấu cảnh báo.
 * @param props - Các hồi, hồi đang mở, hàm tìm hồi có cảnh báo và các việc
 * @returns Mục lục
 */
function ActToc(props: { groups: readonly BlockGroup[]; editor: NotebookEditorProps; isWarned: (group: BlockGroup) => boolean }) {
  const { groups, editor, isWarned } = props;

  return (
    <nav className="ch-nb-toc" aria-label="Mục lục hồi">
      <p className="ch-nb-toc-title">Mục lục</p>
      <div className="ch-nb-toc-actions">
        <button type="button" className="ch-btn" onClick={editor.onOpenAll}>Mở tất cả</button>
        <button type="button" className="ch-btn" onClick={editor.onCloseAll}>Gập tất cả</button>
      </div>
      <ul>
        {groups.map((group) => (
          <li key={`toc-${group.act}`}>
            <button type="button" className="ch-nb-toc-item" data-current={editor.openActs.includes(group.act)} data-warning={isWarned(group)} onClick={() => editor.onToggleAct(group.act)}>
              {`Hồi ${group.act} · ${group.label}`}<small>{`${groupWords(group, editor.blocks)} từ`}</small>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Trình sửa kịch bản kiểu notebook: mục lục hồi dính bên trái, cột chữ giữa, mỗi khối đọc như chữ sách và sửa tại chỗ.
 *
 * @param props - Khối, hồi, cảnh báo, trạng thái mở/sửa và các việc thay đổi.
 * @returns Mục lục và cột chữ.
 */
export function NotebookEditor(props: NotebookEditorProps) {
  const { blocks, originalBlocks, actLabels, warningBlocks, openActs } = props;
  const groups = groupBlocksByAct(actsOf(blocks, props.blockActs), actLabels);
  const isSingle = groups.length <= 1;
  const isWarned = (group: BlockGroup) => group.blockIndexes.some((index) => warningBlocks.includes(index));
  const isEdited = (group: BlockGroup) => group.blockIndexes.some((index) => blocks[index].text !== originalBlocks[index]?.text);

  return (
    <>
      {!isSingle && <ActToc groups={groups} editor={props} isWarned={isWarned} />}
      <div className="ch-nb-text">
        {groups.map((group) => <ActView key={`act-${group.act}`} group={group} isOpen={isSingle || openActs.includes(group.act)} isSingle={isSingle} hasWarning={isWarned(group)} hasEdit={isEdited(group)} editor={props} />)}
      </div>
    </>
  );
}
