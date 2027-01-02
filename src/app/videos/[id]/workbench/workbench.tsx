"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { InspectorPane } from "./inspector-pane";
import { selectionStartTime } from "./selection-url";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { automaticScaleFor } from "./lane-layout";
import { ResourcePane } from "./resource-pane";
import { countScriptWords } from "./stage-model";
import { isPrimaryInPane } from "./primary-action";
import { WorkbenchStage } from "./stage";
import { TimelineLanes } from "./timeline-lanes";
import { adjacentSegmentIndex } from "./timeline-model";
import { legacyEditorHref, videoEditorHref } from "@/lib/studio/editor-href";
import { useLiveProgress } from "../timeline/use-live-progress";
import { ADVANCED_TAB_QUERY, CREW_TAB_QUERY } from "./constants/workbench.constant";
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

/** Dữ liệu của xưởng phim. */
export interface WorkbenchProps {
  /** Phần trang video đã chuyển thành dữ liệu thuần. */
  view: WorkbenchDetailView;
  /** Mô hình bốn làn. */
  tracks: WorkbenchTracks;
  /** Dữ liệu biên tập Chuyện đời, null với kênh khác. */
  editor: WorkbenchEditorBundle | null;
  /** Đường nghe bản thu giọng, null khi chưa có. */
  narrationUrl: string | null;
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
export function Workbench({ view, tracks, editor, narrationUrl, subtitle, reviewLabel, videoPanel, noSource }: WorkbenchProps) {
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const automaticScale = automaticScaleFor({ cues: tracks.cues, duration: tracks.duration });
  const [scale, setScale] = useState(automaticScale);
  const [notes, setNotes] = useState<Record<number, string>>({});

  useLiveProgress(view.refreshMs);
  const defaultSegment = tracks.segments.find((segment) => segment.state === SegmentState.Run)?.index;
  const selection = useWorkbenchSelection({ segments: tracks.segments, cues: tracks.cues, defaultSegment });
  const selectedSegment = tracks.segments.find((segment) => segment.index === selection.segmentIndex);
  const followedSegment = useRef<number | undefined>(undefined);
  const followPlayback = (segmentIndex: number) => {
    followedSegment.current = segmentIndex;
    selection.follow(segmentIndex);
  };
  const initialTime = selectionStartTime({ selection, segments: tracks.segments, cues: tracks.cues });
  const { duration, segments } = tracks;
  const hasVideo = view.player !== null;
  const { mediaRef, needleRef, mediaEvents, time, seek, togglePlay, playing, message } = useWorkbenchPlayback({
    duration, segments, selectedSegment, hasVideo, initialTime, scale, onSegmentChange: followPlayback,
  });
  useEffect(() => {
    if (followedSegment.current === selection.segmentIndex) {
      followedSegment.current = undefined;

      return;
    }
    seek(initialTime);
  }, [selection.segmentIndex, selection.cueIndex, selection.isCueExplicit, initialTime, seek]);
  const actions = useWorkbenchActions({ videoId: view.videoId, assetId: view.assetId, thumbnailId: view.thumbnailId, editor, metadataIssues: view.box.metadataIssues });
  const chrome = useWorkbenchChrome({ view, tracks, editor, handlers: actions.handlers, isBusy: actions.isBusy, actionError: actions.error, actionOk: actions.ok });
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
  const notedSegments = Object.entries(notes).filter(([, text]) => text.trim() !== "").map(([index]) => Number(index));
  const playSelectedSegment = () => {
    if (!selectedSegment) return;

    seek(selectedSegment.start);
    if (!playing) void togglePlay();
  };
  const selectCue = (cueIndex: number) => {
    const cue = tracks.cues.find((item) => item.index === cueIndex);
    if (cue) chooseSegment(cue.segmentIndex, cue.index);
  };
  const jumpToRetell = firstRetellCue ? () => chooseSegment(firstRetellCue.segmentIndex, firstRetellCue.index) : null;
  const waveformUrl = downloadHref ?? view.player?.src ?? null;
  const sheetStyle = tracks.spriteUrl ? ({ "--storyboard": `url(${tracks.spriteUrl})` } as CSSProperties) : undefined;

  return (
    <div className="wb-root" style={sheetStyle}>
      <WorkbenchTopBar
        videoId={view.videoId} title={view.title} subtitle={subtitle} chip={chrome.chip} reviewLabel={reviewLabel} primary={chrome.primary} onPrimary={chrome.onPrimary}
        isBusy={actions.isBusy} isPrimaryInPane={isPrimaryInPane({ hasNoSource: Boolean(noSource), primary: chrome.primary, box: view.box })} downloadHref={downloadHref} menuLinks={menuLinksOf(view, editor)} onRepublish={chrome.onRepublish}
        onHistory={editor ? () => setIsHistoryOpen((open) => !open) : null} isHistoryOpen={isHistoryOpen}
      />
      <div><WorkbenchStatusBar view={chrome.stripView} onJumpToRetell={jumpToRetell} /></div>
      <main className="wb-main">
        <ResourcePane
          chapterTitle={view.chapterTitle} chapterHref={view.chapterHref} narrationUrl={narrationUrl} narratorLabel="" segments={tracks.segments}
          cueCount={tracks.cues.length} wordCount={countScriptWords(tracks.cues)} duration={tracks.duration} music={tracks.music}
          hasPortraits={(editor?.model.portraits.length ?? 0) > 0} selectedSegment={selection.segmentIndex} onSelect={chooseSegment}
        />
        <section className="wb-center" aria-label="Trình phát">
          {noSource ? <div className="wb-stage">{noSource}</div> : (
            <WorkbenchStage
              key={view.player?.src}
              player={view.player} emptyText={view.box.body} mediaRef={mediaRef} mediaEvents={mediaEvents} time={time} duration={tracks.duration} isPlaying={playing}
              message={message} segment={selectedSegment} onSeek={seek} onStep={stepSegment} onTogglePlay={togglePlay} onPlaySegment={playSelectedSegment}
            />
          )}
        </section>
        <InspectorPane
          videoId={view.videoId} assetId={view.assetId} box={view.box} segments={tracks.segments} cues={tracks.cues} selectedSegment={selection.segmentIndex}
          selectedCue={selection.isCueExplicit ? selection.cueIndex : undefined} hasVideo={hasVideo} editor={editor} notes={notes} isHistoryOpen={isHistoryOpen}
          videoPanel={videoPanel} scene={selection.scene} onNoteChange={(index, text) => setNotes((current) => ({ ...current, [index]: text }))} onStep={stepSegment}
          onSelectCue={selectCue} onFilterScene={selection.filterScene} onPlaySegment={playSelectedSegment}
        />
      </main>
      <section className="wb-tl" aria-label="Timeline">
        <TimelineLanes
          tracks={tracks} selectedSegment={selection.segmentIndex} selectedCue={selection.isCueExplicit ? selection.cueIndex : undefined} notedSegments={notedSegments} scale={scale} automaticScale={automaticScale}
          time={time} isPlaying={playing} hasAudio={hasVideo} waveformUrl={waveformUrl} needleRef={needleRef} onScale={setScale} onSeek={seek} onSelect={chooseSegment}
          onStep={stepSegment} onTogglePlay={togglePlay}
        />
      </section>
    </div>
  );
}
