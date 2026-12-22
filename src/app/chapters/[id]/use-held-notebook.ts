"use client";

import { useMemo, useState } from "react";
import { actNumbersOf, blockIndexAtOffset, countBlockWords, countEditedBlocks, groupBlocksByAct, joinBlocks, replaceBlockText, splitBlocks } from "./held-blocks";
import { BLOCK_DOM_PREFIX } from "./notebook-editor";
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

/**
 * Trạng thái và thao tác của trình sửa kịch bản theo khối: khối, hồi mở, khối đang sửa, nhảy cảnh báo.
 *
 * @param input - Toàn văn gốc, vị trí cảnh báo, số hồi từng khối, nhãn hồi
 * @returns Giá trị dẫn xuất và các việc đổi trạng thái
 */
export function useHeldNotebook({ content, warningOffset, blockActs, actLabels, hasGlobalIssues }: HeldNotebookInput) {
  const originalBlocks = useMemo(() => splitBlocks(content), [content]);
  const [blocks, setBlocks] = useState(originalBlocks);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [cursor, setCursor] = useState(-1);
  const warningBlocks = useMemo(() => {
    const index = warningOffset === null ? -1 : blockIndexAtOffset(originalBlocks, warningOffset);

    return index >= 0 ? [index] : [];
  }, [warningOffset, originalBlocks]);
  const actsOfBlocks = useMemo(() => actNumbersOf(originalBlocks, blockActs), [blockActs, originalBlocks]);
  const groups = useMemo(() => groupBlocksByAct(actsOfBlocks, actLabels), [actsOfBlocks, actLabels]);
  const [openActs, setOpenActs] = useState(() => initialOpenActs({ groups, warningBlocks, hasGlobalIssues }));

  const openActOf = (index: number) => {
    const act = groups.find((group) => group.blockIndexes.includes(index))?.act;
    setOpenActs((current) => (act === undefined || current.includes(act) ? current : toggleAct(current, act)));
  };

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
    const target = nextEditTarget(editingIndex ?? 0, delta, blocks.length);
    if (target === null) {
      stopEdit();

      return;
    }

    openActOf(target);
    setEditingIndex(target);
  };

  const goToAct = (act: number) => {
    setOpenActs((current) => ensureActOpen(current, act));
    window.requestAnimationFrame(() => document.getElementById(`held-act-${act}`)?.scrollIntoView());
  };
  const totalWords = blocks.reduce((sum, block) => sum + countBlockWords(block.text), 0);
  const changeBlock = (index: number, text: string) => setBlocks((current) => replaceBlockText(current, index, text));
  const toggle = (act: number) => setOpenActs((current) => toggleAct(current, act));
  const state = { blocks, originalBlocks, groups, warningBlocks, openActs, editingIndex, cursor, totalWords };
  const derived = { joined: joinBlocks(blocks), editedCount: countEditedBlocks(blocks, originalBlocks) };
  const actions = {
    toggleAct: toggle, goToAct, openAll: () => setOpenActs(openAllActs(groups)), closeAll: () => setOpenActs(closeAllActs()),
    startEdit: setEditingIndex, stopEdit, moveEdit, jumpToWarning, changeBlock,
  };

  return { ...state, ...derived, ...actions };
}
