"use client";

import { radioDraftRestriction } from "@/lib/radio-editor/publication";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";

import { useRadioDraft, type RadioEditorProps } from "./use-radio-draft";
import { RadioToolbar } from "./toolbar";
import { useRadioSelection } from "./use-radio-selection";
import { useState } from "react";
import { RadioPreview, SegmentList } from "./viewer";
import { EditHistory } from "./history";
import { RadioInspector, type RadioInspectorTab } from "./inspector";
import { RadioTimeline } from "./timeline";
import { saveRadioEdit, undoRadioEdit } from "./actions";
import { useRadioPlayback } from "./use-radio-playback";
import { queueRadioExport } from "./export-action";
import { RadioDeskBar, type RadioDesk } from "./desk-bar";

/** Nhãn cho vòng đời lượt xuất gần nhất. */
const JOB_LABELS: Record<RadioJobStatus, string> = {
  [RadioJobStatus.Queued]: "Đang chờ runner",
  [RadioJobStatus.Running]: "Đang xuất video",
  [RadioJobStatus.Failed]: "Xuất thất bại",
  [RadioJobStatus.Done]: "Chờ chủ kênh duyệt",
};
/** Dữ liệu trang cộng thanh tải về và duyệt/đăng. */
export interface RadioEditorPageProps extends RadioEditorProps {
  /** Tải về, duyệt/đăng và nháp cũ của video. */
  desk: RadioDesk;
}

/** Playback giữ đồng hồ toàn video; điều hướng đoạn và câu đồng bộ với Back/Forward. */
export function RadioEditor({ model, history, job, desk }: RadioEditorPageProps) {
  const { scene, segment, cue, selectionKey, initialTime, selectSegment, filterScene } = useRadioSelection(model);
  const initialTab = model.lifeScenes ? RadioEditKind.Camera : RadioEditKind.Caption;
  const [tab, setTab] = useState<RadioInspectorTab>(initialTab);
  const draftControls = useRadioDraft({
    model,
    history,
    job,
    segment,
    cue,
    openCaption: () => setTab(RadioEditKind.Caption),
  });
  const playback = useRadioPlayback({
    model,
    segment,
    initialTime,
    selectionKey,
    setMessage: draftControls.setMessage,
  });
  const editRestriction = radioDraftRestriction(model);

  function select(index: number, cueIndex?: number) {
    const changed = selectSegment(index, cueIndex);
    if (!changed) playback.seek(initialTime);
  }

  return (
    <div className="ve-workspace">
      <RadioToolbar
        model={model}
        historyOpen={draftControls.openHistory}
        canSuggest={!model.lifeScenes && !editRestriction && !!cue && !draftControls.busy}
        canExport={!editRestriction && !draftControls.busy && !draftControls.activeJob && Boolean(model.hasExportChanges)}
        onHistory={() => draftControls.setOpenHistory(!draftControls.openHistory)}
        onSuggest={draftControls.requestSuggestion}
        onExport={() =>
          draftControls.run(
            () => queueRadioExport({ videoId: model.videoId, revision: history.revision }),
            "Đã xếp hàng xuất video.",
          )
        }
      />
      <RadioDeskBar desk={desk} />
      {editRestriction && <p className="ve-status">{editRestriction}</p>}
      {(draftControls.message || job) && (
        <div className="ve-status" role="status">
          {draftControls.message}
          {draftControls.message && job && " · "}
          {job && `${job.summary || JOB_LABELS[job.status]} · bản ${job.revision}`}
        </div>
      )}
      {draftControls.openHistory && (
        <EditHistory
          entries={history.entries}
          canUndo={!editRestriction && !draftControls.busy && draftControls.undoable}
          onUndo={() => draftControls.run(() => undoRadioEdit(draftControls.draft), "Đã hoàn tác chỉnh sửa cuối.")}
        />
      )}
      <div className="ve-panels">
        <SegmentList model={model} segment={segment} select={select} />
        <RadioPreview model={model} segment={segment} select={select} playback={playback} tab={tab} onTab={setTab} />
        {segment ? (
          <RadioInspector
            key={`${selectionKey}/${history.revision}`}
            model={model}
            segment={segment}
            cue={cue}
            revision={history.revision}
            busy={draftControls.busy || Boolean(editRestriction)}
            tab={tab}
            onTab={setTab}
            suggestion={draftControls.suggestionText}
            scene={scene}
            onFilter={filterScene}
            onCue={(index) => {
              const c = model.cues.find((item) => item.index === index);
              if (c) select(c.segmentIndex, index);
            }}
            onSave={(change) =>
              draftControls.run(
                () => saveRadioEdit({ ...draftControls.draft, segmentIndex: segment.index, change }),
                "Đã lưu chỉnh sửa.",
              )
            }
          />
        ) : (
          <aside className="ve-inspector">
            <h2>Thuộc tính</h2>
            <p className="ve-empty">Chưa có đoạn được xác định trong bản dựng.</p>
          </aside>
        )}
      </div>
      <RadioTimeline
        model={model}
        time={playback.time}
        selected={segment?.index ?? -1}
        cueIndex={cue?.index}
        onSeek={playback.seek}
        onSelect={(i, c) => {
          select(i, c);
          if (c !== undefined) setTab(RadioEditKind.Caption);
        }}
      />
    </div>
  );
}
