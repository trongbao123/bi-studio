"use client";

import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { CHAPTER_FLOW_STATUS_ARIA } from "@/lib/story/constants/chapter-page.constant";
import { ChapterFlowStatus } from "@/lib/story/enums/ChapterFlowStatus.enum";
import { ChapterFlowTargetKind } from "@/lib/story/enums/ChapterFlowTargetKind.enum";
import type { ChapterFlowStep } from "@/lib/story/chapter-flow";
import { flowDetailText } from "@/lib/story/chapter-flow-text";
import { useChapterNav } from "./chapter-nav";

/** Kích thước biểu tượng trong bước. */
const ICON_SIZE = 11;

/** Các loại đích chuyển chế độ hoặc tab ngay trong trang. */
const LOCAL_KINDS: ChapterFlowTargetKind[] = [ChapterFlowTargetKind.Cards, ChapterFlowTargetKind.WriteTab, ChapterFlowTargetKind.DoctorTab, ChapterFlowTargetKind.ReadView];

/** Đầu vào dải quy trình. */
interface ChapterFlowBarProps {
  /** Chín bước của dải. */
  steps: ChapterFlowStep[];
}

/**
 * Biểu tượng đầu bước: dấu tích khi xong, dấu chấm than khi lỗi, số thứ tự còn lại.
 * @param props - Bước và vị trí.
 * @returns Biểu tượng.
 */
function StepIcon({ step, index }: { step: ChapterFlowStep; index: number }) {
  if (step.status === ChapterFlowStatus.Done || step.status === ChapterFlowStatus.Review) {
    return <Check size={ICON_SIZE} aria-hidden="true" />;
  }

  return <>{step.status === ChapterFlowStatus.Failed ? "!" : index + 1}</>;
}

/**
 * Dải quy trình chín bước dưới thanh trên: xong xanh, hiện tại tím, lỗi đỏ, cần xem vàng; bấm được khi đã tới.
 * @param props - Chín bước.
 * @returns Thanh điều hướng quy trình.
 */
export function ChapterFlowBar({ steps }: ChapterFlowBarProps) {
  const nav = useChapterNav();

  return (
    <nav className="ch-flow" aria-label="Quy trình chương">
      {steps.map((step, index) => {
        const current = step.status === ChapterFlowStatus.Current;
        const detail = flowDetailText(step.detail);
        const aria = `${step.label}: ${CHAPTER_FLOW_STATUS_ARIA[step.status]}, ${detail}`;
        const classes = `ch-step ${step.status}`;
        const body = (
          <>
            <span className="ic"><StepIcon step={step} index={index} /></span>
            <span className="nm">{step.label}</span>
            <span className="tm">{detail}{step.target.kind === ChapterFlowTargetKind.External && <ExternalLink size={ICON_SIZE} aria-hidden="true" style={{ marginLeft: 3, verticalAlign: -1 }} />}</span>
          </>
        );
        const key = `flow-${step.id}`;

        if (LOCAL_KINDS.includes(step.target.kind)) {
          return <button key={key} type="button" className={classes} aria-label={aria} aria-current={current ? "step" : undefined} onClick={() => nav.openTarget(step.target.kind)}>{body}</button>;
        }

        if (step.target.kind === ChapterFlowTargetKind.Video && step.target.href) {
          return <Link key={key} href={step.target.href} className={classes} aria-label={aria} aria-current={current ? "step" : undefined}>{body}</Link>;
        }

        if (step.target.kind === ChapterFlowTargetKind.External && step.target.href) {
          return <a key={key} href={step.target.href} target="_blank" rel="noreferrer" className={classes} aria-label={aria} aria-current={current ? "step" : undefined}>{body}</a>;
        }

        return <span key={key} className={classes} aria-label={aria} aria-disabled="true" aria-current={current ? "step" : undefined}>{body}</span>;
      })}
    </nav>
  );
}
