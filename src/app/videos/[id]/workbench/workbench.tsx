"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { TimelineLanes } from "./timeline-lanes";
import { adjacentSegmentIndex } from "./timeline-model";
import { legacyEditorHref, videoEditorHref } from "@/lib/studio/editor-href";
import { useLiveProgress } from "../timeline/use-live-progress";
import { ADVANCED_TAB_QUERY, CREW_TAB_QUERY, ZOOM_LEVELS } from "./constants/workbench.constant";
import type { WorkbenchEditorBundle } from "./load-workbench";
import { WorkbenchStatusBar } from "./status-bar";
import { WorkbenchTopBar, type WorkbenchMenuLink } from "./top-bar";
import { useWorkbenchChrome } from "./use-workbench-chrome";
import { useWorkbenchActions } from "./use-workbench-actions";
import { useWorkbenchPlayback } from "./use-workbench-playback";
import { useWorkbenchSelection } from "./use-workbench-selection";
import type { WorkbenchDetailView } from "./workbench-view";
import type { WorkbenchTracks } from "./workbench-tracks";
import "./workbench.css";

/** Mức thu phóng mặc định của timeline cho tới khi làn có điều khiển riêng. */
const DEFAULT_SCALE = ZOOM_LEVELS[1];

/** Dữ liệu của xưởng phim. */
export interface WorkbenchProps {
  /** Phần trang video đã chuyển thành dữ liệu thuần. */
  view: WorkbenchDetailView;
  /** Mô hình bốn làn. */
  tracks: WorkbenchTracks;
  /** Dữ liệu biên tập Chuyện đời, null với kênh khác. */
  editor: WorkbenchEditorBundle | null;
  /** Dòng phụ dưới tên video. */
  subtitle: string;
  /** Chữ chip Đã soát/Chưa soát, null khi không có editor. */
  reviewLabel: string | null;
  /** QC, tiêu đề và công cụ dựng ở server. */
  videoPanel: ReactNode;
  /** Vùng giữa thay cho trình phát khi Chuyện đời chưa có đoạn nào. */
  noSource: ReactNode;
}

/**
 * Lối vào của menu Nâng cao: tab Nâng cao, Đoàn phim, trình dựng cũ của kênh khác và màn cũ xử lý nháp.
 *
 * @param view - Dữ liệu video.
 * @param editor - Dữ liệu biên tập, null với kênh khác.
 * @returns Các lối vào.
 */
function menuLinksOf(view: WorkbenchDetailView, editor: WorkbenchEditorBundle | null): WorkbenchMenuLink[] {
  const base = `/videos/${view.videoId}`;
  const links: WorkbenchMenuLink[] = [
    { key: "advanced", label: "Nâng cao", href: `${base}${ADVANCED_TAB_QUERY}` },
    { key: "crew", label: "Đoàn phim", href: `${base}${CREW_TAB_QUERY}` },
  ];
  if (editor === null) links.push({ key: "editor", label: "Mở trình dựng", href: videoEditorHref({ videoId: view.videoId, life: false }) });
  if (editor?.desk.legacyDraft) links.push({ key: "legacy", label: "Mở nháp ở màn cũ", href: legacyEditorHref(view.videoId) });

  return links;
}

/**
 * Xưởng phim: một màn gom trình phát, tài nguyên, chi tiết và timeline của một video.
 *
 * @param props - Dữ liệu đã tải ở server.
 * @returns Màn xưởng.
 */
export function Workbench({ view, tracks, editor, subtitle, reviewLabel, videoPanel, noSource }: WorkbenchProps) {
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [scale, setScale] = useState(DEFAULT_SCALE);

  useLiveProgress(view.refreshMs);
  const selection = useWorkbenchSelection({ segments: tracks.segments, cues: tracks.cues });
  const selectedSegment = tracks.segments.find((segment) => segment.index === selection.segmentIndex);
  const initialTime = selectedSegment?.start ?? 0;
  const { duration, segments } = tracks;
  const hasVideo = view.player !== null;
  const { mediaRef, needleRef, mediaEvents, time, seek, togglePlay, playing } = useWorkbenchPlayback({
    duration, segments, selectedSegment, hasVideo, initialTime, scale, onSegmentChange: selection.follow,
  });
  const actions = useWorkbenchActions({ videoId: view.videoId, assetId: view.assetId, editor });
  const chrome = useWorkbenchChrome({ view, tracks, editor, handlers: actions.handlers, isBusy: actions.isBusy, actionError: actions.error });
  const downloadHref = editor?.desk.downloadUrl ?? null;
  const firstRetellCue = tracks.cues.find((cue) => cue.needsTts);
  const chooseSegment = (segmentIndex: number, cueIndex?: number) => {
    selection.select(segmentIndex, cueIndex);
    const cue = tracks.cues.find((item) => item.index === cueIndex);
    const target = tracks.segments.find((segment) => segment.index === segmentIndex);
    seek(cue?.start ?? target?.start ?? 0);
  };
  const stepSegment = (direction: -1 | 1) => {
    const next = adjacentSegmentIndex({ segments: tracks.segments, currentIndex: selection.segmentIndex, direction });
    if (next !== undefined) chooseSegment(next);
  };
  const jumpToRetell = firstRetellCue ? () => chooseSegment(firstRetellCue.segmentIndex, firstRetellCue.index) : null;
  const waveformUrl = downloadHref ?? view.player?.src ?? null;
  const sheetStyle = tracks.spriteUrl ? ({ "--storyboard": `url(${tracks.spriteUrl})` } as CSSProperties) : undefined;
  const clock = Math.floor(time);

  return (
    <div className="wb-root" style={sheetStyle}>
      <WorkbenchTopBar
        videoId={view.videoId} title={view.title} subtitle={subtitle} chip={chrome.chip} reviewLabel={reviewLabel} primary={chrome.primary} onPrimary={chrome.onPrimary}
        isBusy={actions.isBusy} downloadHref={downloadHref} menuLinks={menuLinksOf(view, editor)} onRepublish={chrome.onRepublish}
        onHistory={editor ? () => setIsHistoryOpen((open) => !open) : null} isHistoryOpen={isHistoryOpen}
      />
      <div><WorkbenchStatusBar view={chrome.stripView} onJumpToRetell={jumpToRetell} /></div>
      <main className="wb-main">
        <aside className="wb-pane wb-left" aria-label="Tài nguyên">
          <div className="wb-pane-h"><span className="wb-t1">Tài nguyên</span><span className="wb-t3">{tracks.segments.length} đoạn</span></div>
        </aside>
        <section className="wb-center" aria-label="Trình phát">
          <div className="wb-stage">
            {noSource ?? (
              <video ref={mediaRef} src={view.player?.src} poster={view.player?.poster} controls {...mediaEvents} data-clock={clock} />
            )}
          </div>
        </section>
        <aside className="wb-pane wb-right" aria-label="Chi tiết">
          <div className="wb-pane-h"><span className="wb-t1">Cả video</span></div>
          <div className="wb-scroll"><div className="wb-pane-body">{videoPanel}</div></div>
        </aside>
      </main>
      <section className="wb-tl" aria-label="Timeline">
        <TimelineLanes
          tracks={tracks} selectedSegment={selection.segmentIndex} selectedCue={selection.isCueExplicit ? selection.cueIndex : undefined} scale={scale} automaticScale={DEFAULT_SCALE}
          time={time} isPlaying={playing} hasAudio={hasVideo} waveformUrl={waveformUrl} needleRef={needleRef} onScale={setScale} onSeek={seek} onSelect={chooseSegment}
          onStep={stepSegment} onTogglePlay={togglePlay}
        />
      </section>
    </div>
  );
}
