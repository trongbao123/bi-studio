"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useLiveProgress } from "../timeline/use-live-progress";
import { ADVANCED_TAB_QUERY, CREW_TAB_QUERY } from "./constants/workbench.constant";
import { DRAWING_SITE, DRAWING_STEPS, PROGRESS_COPY } from "./constants/render-progress.constant";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import { RenderPhase } from "./enums/RenderPhase.enum";
import { ProgressResourcesPane, ProgressStepsPane, type ProgressResources } from "./render-progress-panes";
import type { RenderProgressView } from "./render-progress-view";
import { SectionViewer } from "./render-progress-viewer";
import { WorkbenchTopBar, type WorkbenchMenuLink } from "./top-bar";
import { useWorkbenchActions } from "./use-workbench-actions";
import "./workbench.css";
import "./render-progress.css";

const ICON_SIZE = 16;

const NO_PRIMARY = { kind: PrimaryActionKind.None, label: "", lockedReason: null, reviewKind: null, ownerButton: null };

function DrawingSlot({ view }: Readonly<{ view: RenderProgressView }>) {
  const next = view.images.find((image) => image.url === null);

  return (
    <div className="wbp-slot">
      <div className="wbp-ghost">
        <svg viewBox="0 0 100 150" aria-hidden="true"><path d="M8 150c0-42 16-60 42-60s42 18 42 60" /><ellipse cx="50" cy="55" rx="23" ry="28" /></svg>
      </div>
      <div className="wbp-info">
        <div>
          {next && <h2>{`${PROGRESS_COPY.nextDrawing}: ${next.label.toLocaleLowerCase("vi-VN")}`}</h2>}
          <p className="wbp-muted">{PROGRESS_COPY.drawingHint}</p>
        </div>
        <ol className="wbp-todo">{DRAWING_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
        <a className="wb-btn wb-cta" href={DRAWING_SITE} target="_blank" rel="noreferrer">{PROGRESS_COPY.openSite}<ExternalLink size={ICON_SIZE} aria-hidden="true" /></a>
      </div>
    </div>
  );
}

function keptText({ cells }: RenderProgressView): string | null {
  const count = cells.filter((cell) => cell.url !== null).length;
  const text = count > 0 ? `${count} đoạn đã xong vẫn xem được bên dưới.` : null;

  return text;
}

function hasViewer({ phase, cells, isUnrecordedRun }: RenderProgressView): boolean {
  if (isUnrecordedRun) return false;

  return cells.length > 0 || phase === RenderPhase.Composing || phase === RenderPhase.Preparing;
}

/**
 * Vùng giữa: dòng lớn, số liệu, khung chờ vẽ hoặc trình phát đoạn.
 *
 * @param props - View tiến độ, việc dựng lại (null khi không dựng lại được) và trang sửa chương.
 * @returns Vùng giữa.
 */
export function RenderProgressCenter({ view, onRerender, editChapterHref = null }: Readonly<{ view: RenderProgressView; onRerender: (() => void) | null; editChapterHref?: string | null }>) {
  const isFailed = view.phase === RenderPhase.Failed;
  const kept = isFailed ? keptText(view) : null;

  return (
    <div className={isFailed ? "wbp-col wbp-tall" : "wbp-col"}>
      <div className={isFailed ? "wbp-head wbp-failed" : "wbp-head"}>
        <div>
          <h1>{view.headline}</h1>
          {view.failureText && <p>{view.failureText}</p>}
          {kept && <p>{kept}</p>}
          {view.holdReason && <p>{view.holdReason}</p>}
          {view.idleText && <p className="wbp-idle">{view.idleText}</p>}
          <p className="wbp-facts">
            {view.facts.map((fact) => <span key={fact.label}>{fact.label} <b>{fact.value}</b> {fact.suffix}</span>)}
          </p>
        </div>
        {isFailed && onRerender && <button type="button" className="wb-btn wb-cta" onClick={onRerender}>{PROGRESS_COPY.rerender}</button>}
        {isFailed && !onRerender && editChapterHref && <Link href={editChapterHref} className="wb-btn wb-cta">{PROGRESS_COPY.editChapter}</Link>}
      </div>
      {view.missingSectionsNote && <p className="wbp-missing">{view.missingSectionsNote}</p>}
      {view.phase === RenderPhase.Waiting && <DrawingSlot view={view} />}
      {view.phase !== RenderPhase.Waiting && !view.missingSectionsNote && hasViewer(view) && <SectionViewer cells={view.cells} />}
    </div>
  );
}

/** Dữ liệu của cả màn tiến độ. */
export interface RenderProgressScreenProps extends ProgressResources {
  /** Video. */
  videoId: number;
  /** Tên video. */
  title: string;
  /** Dòng phụ dưới tên video. */
  subtitle: string;
  /** Nội dung tiến độ. */
  view: RenderProgressView;
  /** Chu kỳ tự làm mới, null khi không cần. */
  refreshMs: number | null;
  /** Bản xuất đang có, null khi chưa có. */
  assetId: number | null;
  /** Đường tải bản cũ, null khi không có. */
  downloadHref: string | null;
  /** Dựng lại được lúc này. */
  canRerender: boolean;
  /** Trang sửa chương khi chương bị giữ, null khi không cần. */
  editChapterHref: string | null;
}

/**
 * Màn tiến độ dựng của video radio: thay cho xưởng khi lượt dựng đang chờ, đang chạy hoặc lỗi.
 *
 * @param props - Dữ liệu đã tải ở server.
 * @returns Màn đủ thanh trên, ba cột và dòng chân.
 */
export function RenderProgressScreen(props: Readonly<RenderProgressScreenProps>) {
  const { videoId, title, subtitle, view, refreshMs, assetId, downloadHref, canRerender, editChapterHref, chapterHref, scriptWords, narrationUrl } = props;
  useLiveProgress(refreshMs);
  const actions = useWorkbenchActions({ videoId, assetId, thumbnailId: null, editor: null });
  const onRerender = canRerender ? actions.handlers.owner.rerender : null;
  const base = `/videos/${videoId}`;
  const menuLinks: WorkbenchMenuLink[] = [
    { key: "advanced", label: "Nâng cao", href: `${base}${ADVANCED_TAB_QUERY}` },
    { key: "crew", label: "Đoàn phim", href: `${base}${CREW_TAB_QUERY}` },
    { key: "chapter", label: PROGRESS_COPY.editChapter, href: chapterHref },
  ];
  const notice = actions.error ?? actions.ok;

  return (
    <div className="wb-root wbp-root">
      <WorkbenchTopBar
        videoId={videoId} title={title} subtitle={subtitle} chip={{ tone: view.tone, text: view.chipText }} reviewLabel={null} primary={NO_PRIMARY} onPrimary={null}
        isBusy={actions.isBusy} downloadHref={downloadHref} menuLinks={menuLinks} onRepublish={null} onRerender={onRerender} onHistory={null} isHistoryOpen={false}
      />
      <main className="wbp-main">
        <ProgressResourcesPane view={view} chapterHref={chapterHref} scriptWords={scriptWords} narrationUrl={narrationUrl} />
        <section className="wbp-center" aria-label="Tiến độ dựng">
          <RenderProgressCenter view={view} onRerender={onRerender} editChapterHref={editChapterHref} />
        </section>
        <ProgressStepsPane view={view} />
      </main>
      <footer className="wbp-foot" role="status">{notice ?? PROGRESS_COPY.timelineLater}</footer>
    </div>
  );
}
