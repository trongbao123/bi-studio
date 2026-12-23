"use client";

import { useMemo, useState } from "react";
import { actNumbersOf, blockIndexAtOffset, countBlockWords, countEditedBlocks, groupBlocksByAct, joinBlocks, replaceBlockText, splitBlocks, type BlockGroup, type HeldBlock } from "./held-blocks";
import { ACT_DOM_PREFIX, BLOCK_DOM_PREFIX } from "./notebook-editor";
import { closeAllActs, ensureActOpen, initialOpenActs, nextEditTarget, nextWarningCursor, openAllActs, toggleAct } from "./notebook-state";

/** Đầu vào của trạng thái trình sửa theo khối. */
interface HeldNotebookInput {
  /** Toàn văn gốc của chương. */
  content: string;
  /** Vị trí ký tự của cảnh báo đã định vị, null khi không có. */
  warningOffset: number | null;
  /** Số hồi của từng khối của `content`; rỗng khi không có dữ liệu hồi. */
  blockActs: readonly number[];
  /** Nhãn các hồi. */
  actLabels: readonly string[];
  /** Còn cảnh báo chung chưa gắn vào khối nào. */
  hasGlobalIssues: boolean;
}

/**
 * Cuộn một khối vào giữa màn hình và trả tiêu điểm cho nó sau khi giao diện cập nhật.
 * @param index - Vị trí khối
 */
function revealBlock(index: number): void {
  window.requestAnimationFrame(() => {
    const element = document.getElementById(`${BLOCK_DOM_PREFIX}${index}`);
    element?.scrollIntoView({ block: "center" });
    element?.focus();
  });
}

/** Đầu vào của trạng thái gập/mở hồi. */
interface ActFoldingInput {
  /** Các hồi. */
  groups: readonly BlockGroup[];
  /** Vị trí các khối có cảnh báo. */
  warningBlocks: readonly number[];
  /** Còn cảnh báo chung chưa gắn vào khối nào. */
  hasGlobalIssues: boolean;
}

/**
 * Các hồi đang mở và các việc gập, mở, tới một hồi.
 *
 * @param input - Các hồi, khối cảnh báo và cờ cảnh báo chung
 * @returns Hồi đang mở kèm các việc đổi
 */
function useActFolding({ groups, warningBlocks, hasGlobalIssues }: ActFoldingInput) {
  const [openActs, setOpenActs] = useState(() => initialOpenActs({ groups, warningBlocks, hasGlobalIssues }));

  const openActOf = (index: number) => {
    const act = groups.find((group) => group.blockIndexes.includes(index))?.act;
    setOpenActs((current) => (act === undefined ? current : ensureActOpen(current, act)));
  };

  const goToAct = (act: number) => {
    setOpenActs((current) => ensureActOpen(current, act));
    window.requestAnimationFrame(() => document.getElementById(`${ACT_DOM_PREFIX}${act}`)?.scrollIntoView());
  };

  const toggle = (act: number) => setOpenActs((current) => toggleAct(current, act));
  const openAll = () => setOpenActs(openAllActs(groups));
  const closeAll = () => setOpenActs(closeAllActs());

  return { openActs, openActOf, goToAct, toggleAct: toggle, openAll, closeAll };
}

/**
 * Khối chứa cảnh báo đã định vị.
 *
 * @param blocks - Các khối lúc mở trình sửa
 * @param offset - Vị trí ký tự của cảnh báo, null khi không có
 * @returns Vị trí các khối có vạch đỏ
 */
function useWarningBlocks(blocks: readonly HeldBlock[], offset: number | null): number[] {
  return useMemo(() => {
    const index = offset === null ? -1 : blockIndexAtOffset(blocks, offset);

    return index >= 0 ? [index] : [];
  }, [offset, blocks]);
}

/** Đầu vào của trạng thái sửa và nhảy giữa các khối. */
interface BlockEditingInput {
  /** Vị trí các khối có cảnh báo. */
  warningBlocks: readonly number[];
  /** Tổng số khối. */
  blockCount: number;
  /** Mở hồi chứa một khối. */
  openActOf: (index: number) => void;
}

/**
 * Khối đang sửa, cảnh báo đã nhảy tới và các việc vào, thoát, chuyển khối.
 *
 * @param input - Khối cảnh báo, tổng số khối và việc mở hồi
 * @returns Trạng thái sửa kèm các việc đổi
 */
function useBlockEditing({ warningBlocks, blockCount, openActOf }: BlockEditingInput) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [cursor, setCursor] = useState(-1);

  const jumpToWarning = () => {
    const next = nextWarningCursor(cursor, warningBlocks.length);
    const target = warningBlocks[next];

    setCursor(next);
    setEditingIndex(null);
    openActOf(target);
    revealBlock(target);
  };

  const stopEdit = () => {
    const leaving = editingIndex;

    setEditingIndex(null);
    if (leaving !== null) {
      revealBlock(leaving);
    }
  };

  const moveEdit = (delta: number) => {
    const target = nextEditTarget(editingIndex ?? 0, delta, blockCount);
    if (target === null) {
      stopEdit();

      return;
    }

    openActOf(target);
    setEditingIndex(target);
  };

  return { editingIndex, cursor, startEdit: setEditingIndex, stopEdit, moveEdit, jumpToWarning };
}

/**
 * Trạng thái và thao tác của trình sửa kịch bản theo khối: khối, hồi mở, khối đang sửa, nhảy cảnh báo.
 *
 * @param input - Toàn văn gốc, vị trí cảnh báo, số hồi từng khối, nhãn hồi
 * @returns Giá trị dẫn xuất và các việc đổi trạng thái
 */
export function useHeldNotebook({ content, warningOffset, blockActs, actLabels, hasGlobalIssues }: HeldNotebookInput) {
  const originalBlocks = useMemo(() => splitBlocks(content), [content]);
  const [blocks, setBlocks] = useState(originalBlocks);
  const warningBlocks = useWarningBlocks(originalBlocks, warningOffset);
  const actsOfBlocks = useMemo(() => actNumbersOf(originalBlocks, blockActs), [blockActs, originalBlocks]);
  const groups = useMemo(() => groupBlocksByAct(actsOfBlocks, actLabels), [actsOfBlocks, actLabels]);
  const { openActOf, ...folding } = useActFolding({ groups, warningBlocks, hasGlobalIssues });

  const { editingIndex, cursor, ...editing } = useBlockEditing({ warningBlocks, blockCount: blocks.length, openActOf });
  const totalWords = blocks.reduce((sum, block) => sum + countBlockWords(block.text), 0);
  const changeBlock = (index: number, text: string) => setBlocks((current) => replaceBlockText(current, index, text));
  const state = { blocks, originalBlocks, groups, warningBlocks, editingIndex, cursor, totalWords };
  const derived = { joined: joinBlocks(blocks), editedCount: countEditedBlocks(blocks, originalBlocks) };
  const actions = { ...editing, changeBlock };

  return { ...state, ...derived, ...folding, ...actions };
}
