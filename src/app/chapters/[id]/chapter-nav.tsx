"use client";

import type { ActionState } from "@/app/actions";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChapterFlowTargetKind } from "@/lib/story/enums/ChapterFlowTargetKind.enum";
import { ChapterSideTab } from "@/lib/story/enums/ChapterSideTab.enum";
import { ChapterStageView } from "@/lib/story/enums/ChapterStageView.enum";
import { CHAPTER_TAB_PARAM, CHAPTER_VIEW_PARAM } from "@/lib/story/constants/chapter-page.constant";

/** Yêu cầu nhảy tới một hồi trong trình đọc; `nonce` đổi mỗi lần bấm để bấm lại cùng hồi vẫn có tác dụng. */
export interface ActJump {
  /** Số hồi cần tới. */
  act: number;
  /** Số thứ tự lần bấm. */
  nonce: number;
}

/** Trạng thái điều hướng dùng chung của trang chương: chế độ giữa, tab phải, sửa chữ, tập trung và nhảy hồi. */
export interface ChapterNav {
  /** Chế độ cột giữa hiện tại, null khi ngoài ChapterNavProvider. */
  view: ChapterStageView | null;
  /** Đổi chế độ cột giữa. */
  setView: (view: ChapterStageView) => void;
  /** Tab cột phải hiện tại, null khi ngoài ChapterNavProvider. */
  tab: ChapterSideTab | null;
  /** Đổi tab cột phải. */
  setTab: (tab: ChapterSideTab) => void;
  /** Đang mở form sửa chữ. */
  editing: boolean;
  /** Mở hoặc đóng form sửa chữ. */
  setEditing: (editing: boolean) => void;
  /** Chế độ tập trung (ẩn hai cột bên). */
  focus: boolean;
  /** Bật hoặc tắt chế độ tập trung. */
  setFocus: (focus: boolean) => void;
  /** Yêu cầu nhảy hồi gần nhất. */
  jump: ActJump | null;
  /** Kết quả hành động gần nhất (duyệt, bỏ duyệt) hiện ở dải thông báo bền. */
  notice: ActionState | null;
  /** Đặt hoặc xoá thông báo. */
  setNotice: (notice: ActionState | null) => void;
  /** Chuyển sang chế độ Đọc và nhảy tới hồi. */
  jumpToAct: (act: number) => void;
  /** Thực hiện đích của một bước trong dải quy trình nếu là chế độ hay tab trong trang. */
  openTarget: (kind: ChapterFlowTargetKind) => void;
}

/** Giá trị khi component được dựng ngoài provider (kiểm thử, loading): mọi thao tác là no-op. */
const IDLE_NAV: ChapterNav = {
  view: null, setView: () => undefined, tab: null, setTab: () => undefined, editing: false, setEditing: () => undefined,
  focus: false, setFocus: () => undefined, jump: null, notice: null, setNotice: () => undefined, jumpToAct: () => undefined, openTarget: () => undefined,
};

/** Ngữ cảnh điều hướng dùng chung của trang chương. */
const NavContext = createContext<ChapterNav>(IDLE_NAV);

/** Đầu vào provider. */
interface ChapterNavProviderProps {
  /** Chế độ giữa ban đầu (đã qua danh sách cho phép của `?view=`). */
  initialView: ChapterStageView;
  /** Tab phải ban đầu (đã qua danh sách cho phép của `?tab=`). */
  initialTab: ChapterSideTab;
  /** Trạng thái dùng làm thuộc tính của vùng gốc. */
  state: string;
  /** Mở sẵn form sửa chữ (kiểm thử). */
  initialEditing?: boolean;
  /** Thông báo có sẵn (kiểm thử). */
  initialNotice?: ActionState | null;
  /** Lớp biến chữ của trang (do server tạo từ next/font). */
  fontClassName: string;
  /** Nội dung trang. */
  children: ReactNode;
}

/**
 * Đọc điều hướng chung của trang chương; ngoài provider trả về bản no-op.
 * @returns Trạng thái và thao tác điều hướng.
 */
export function useChapterNav(): ChapterNav {
  return useContext(NavContext);
}

/**
 * Giữ `?view=` và `?tab=` trên thanh địa chỉ mà không điều hướng lại server.
 * @param view - Chế độ giữa hiện tại.
 * @param tab - Tab phải hiện tại.
 * @returns Không trả giá trị.
 */
function syncUrl(view: ChapterStageView, tab: ChapterSideTab): void {
  const url = new URL(window.location.href);
  url.searchParams.set(CHAPTER_VIEW_PARAM, view);
  url.searchParams.set(CHAPTER_TAB_PARAM, tab);
  window.history.replaceState(window.history.state, "", url);
}

/**
 * Vùng gốc của trang chương: giữ chế độ giữa, tab phải, sửa chữ, tập trung và yêu cầu nhảy hồi cho mọi con.
 * @param props - Giá trị ban đầu, trạng thái trang, lớp chữ và nội dung.
 * @returns Phần tử gốc `.ch` bọc nội dung.
 */
export function ChapterNavProvider({ initialView, initialTab, state, fontClassName, initialEditing = false, initialNotice = null, children }: ChapterNavProviderProps) {
  const [view, setView] = useState(initialView);
  const [tab, setTab] = useState(initialTab);
  const [editing, setEditing] = useState(initialEditing);
  const [notice, setNotice] = useState<ActionState | null>(initialNotice);
  const [focus, setFocus] = useState(false);
  const [jump, setJump] = useState<ActJump | null>(null);

  useEffect(() => {
    syncUrl(view, tab);
  }, [view, tab]);

  const jumpToAct = useCallback((act: number) => {
    setView(ChapterStageView.Read);
    setEditing(false);
    setJump((previous) => ({ act, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);

  const openTarget = useCallback((kind: ChapterFlowTargetKind) => {
    if (kind === ChapterFlowTargetKind.Cards) {
      setView(ChapterStageView.Cards);
    }

    if (kind === ChapterFlowTargetKind.ReadView) {
      setView(ChapterStageView.Read);
    }

    if (kind === ChapterFlowTargetKind.WriteTab) {
      setTab(ChapterSideTab.Tools);
    }

    if (kind === ChapterFlowTargetKind.DoctorTab) {
      setTab(ChapterSideTab.Feedback);
    }

    setEditing(false);
  }, []);

  const value = useMemo<ChapterNav>(
    () => ({ view, setView, tab, setTab, editing, setEditing, focus, setFocus, jump, notice, setNotice, jumpToAct, openTarget }),
    [view, tab, editing, focus, jump, notice, jumpToAct, openTarget],
  );

  return (
    <NavContext.Provider value={value}>
      <div className={`ch ${fontClassName}`} data-state={state} data-focus={focus}>{children}</div>
    </NavContext.Provider>
  );
}
