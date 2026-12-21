"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { CHAPTER_SIDE_TAB_LABELS } from "@/lib/story/constants/chapter-page.constant";
import { ChapterSideTab } from "@/lib/story/enums/ChapterSideTab.enum";
import { useChapterNav } from "./chapter-nav";

/** Các tab theo thứ tự hiển thị. */
const TABS: ChapterSideTab[] = [ChapterSideTab.Cast, ChapterSideTab.Feedback, ChapterSideTab.Tools];

/** Phím mũi tên đổi tab: bước dịch chuyển trong danh sách tab. */
const TAB_KEY_STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

/** Đầu vào cột phải. */
interface ChapterSidePanelProps {
  /** Mã chương, dùng làm tiền tố id riêng của từng panel. */
  chapterId: number;
  /** Tab mặc định khi chưa có điều hướng chung. */
  defaultTab: ChapterSideTab;
  /** Nội dung tab Nhân vật. */
  cast: ReactNode;
  /** Nội dung tab Góp ý và Doctor. */
  feedback: ReactNode;
  /** Nội dung tab Công cụ. */
  tools: ReactNode;
}

/**
 * Cột phải ba tab. Cả ba panel luôn được dựng (giữ chữ đang gõ khi đổi tab), panel không chọn bị ẩn.
 * Mỗi panel có key và id riêng theo tab để React không nhầm các con anh em khi làm mới.
 * @param props - Mã chương, tab mặc định và ba nội dung.
 * @returns Thanh tab và ba panel.
 */
export function ChapterSidePanel({ chapterId, defaultTab, cast, feedback, tools }: ChapterSidePanelProps) {
  const nav = useChapterNav();
  const active = nav.tab ?? defaultTab;
  const contents: Record<ChapterSideTab, ReactNode> = { [ChapterSideTab.Cast]: cast, [ChapterSideTab.Feedback]: feedback, [ChapterSideTab.Tools]: tools };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, tab: ChapterSideTab) => {
    const index = TABS.indexOf(tab);
    const step = TAB_KEY_STEPS[event.key];
    if (step === undefined) {
      return;
    }

    event.preventDefault();
    nav.setTab(TABS[(index + step + TABS.length) % TABS.length]);
  };

  return (
    <>
      <div className="ch-tabs" role="tablist" aria-label="Công cụ chương">
        {TABS.map((tab) => (
          <button
            key={`tab-${chapterId}-${tab}`} type="button" role="tab" id={`chapter-${chapterId}-tab-${tab}`} aria-selected={active === tab}
            aria-controls={`chapter-${chapterId}-panel-${tab}`} tabIndex={active === tab ? 0 : -1} onClick={() => nav.setTab(tab)} onKeyDown={(event) => onKeyDown(event, tab)}
          >
            {CHAPTER_SIDE_TAB_LABELS[tab]}
          </button>
        ))}
      </div>
      {TABS.map((tab) => (
        <div key={`panel-${chapterId}-${tab}`} role="tabpanel" id={`chapter-${chapterId}-panel-${tab}`} aria-labelledby={`chapter-${chapterId}-tab-${tab}`} hidden={active !== tab}>
          {contents[tab]}
        </div>
      ))}
    </>
  );
}
