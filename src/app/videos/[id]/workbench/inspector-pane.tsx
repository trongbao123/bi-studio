"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";
import type { RadioEditorCue, RadioEditorSegment } from "@/lib/radio-editor/types";
import type { RadioEditorChange } from "@/lib/radio-editor/storage-types";
import { saveRadioEdit, undoRadioEdit } from "../edit/actions";
import { EditHistory } from "../edit/history";
import { RadioInspector, type RadioInspectorTab } from "../edit/inspector";
import { useRadioDraft } from "../edit/use-radio-draft";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { OwnerBoxView } from "../owner-box";
import type { OwnerBox } from "../video-detail";
import { NOTE_PLACEHOLDER, NOTE_ROWS } from "./constants/workbench.constant";
import { InspectorTab } from "./enums/InspectorTab.enum";
import { defaultInspectorTab, noteAvailability, segmentHeader } from "./inspector-model";
import type { WorkbenchEditorBundle } from "./load-workbench";
import { workbenchSegmentNotes } from "./segment-notes";
import { playSegmentAvailability } from "./stage-model";
import type { WorkbenchCue, WorkbenchSegment } from "./workbench-tracks";
import "../edit/editor.css";

/** Cỡ biểu tượng trên đầu thẻ đoạn, pixel. */
const ICON_SIZE = 16;

/** Dữ liệu và việc của cột chi tiết. */
export interface InspectorPaneProps {
  /** Video. */
  videoId: number;
  /** Bản xuất đang duyệt, null khi chưa có. */
  assetId: number | null;
  /** Hộp Việc của bạn. */
  box: OwnerBox;
  /** Các đoạn. */
  segments: readonly WorkbenchSegment[];
  /** Các câu. */
  cues: readonly WorkbenchCue[];
  /** Đoạn đang chọn. */
  selectedSegment: number | undefined;
  /** Câu đang chọn rõ. */
  selectedCue: number | undefined;
  /** Có video để phát. */
  hasVideo: boolean;
  /** Dữ liệu biên tập Chuyện đời, null với kênh khác. */
  editor: WorkbenchEditorBundle | null;
  /** Ghi chú đã gõ theo số thứ tự đoạn, giữ ở vỏ để không mất khi làm mới. */
  notes: Readonly<Record<number, string>>;
  /** Lịch sử chỉnh sửa đang mở. */
  isHistoryOpen: boolean;
  /** QC, tiêu đề và công cụ dựng ở server. */
  videoPanel: ReactNode;
  /** Bối cảnh đang lọc trong kho clip. */
  scene: string | null;
  /** Gõ ghi chú cho một đoạn. */
  onNoteChange: (segmentIndex: number, text: string) => void;
  /** Sang đoạn trước (-1) hoặc sau (1). */
  onStep: (direction: -1 | 1) => void;
  /** Chọn một câu theo chỉ số toàn video. */
  onSelectCue: (cueIndex: number) => void;
  /** Đổi bộ lọc bối cảnh. */
  onFilterScene: (scene: string) => void;
  /** Phát từ đầu đoạn đang chọn. */
  onPlaySegment: () => void;
}

/** Công cụ chỉnh sửa Chuyện đời đã gắn với lịch sử và bản nháp. */
interface EditorTools {
  /** Bản nháp và các việc ghi. */
  draft: ReturnType<typeof useRadioDraft>;
  /** Nhóm thuộc tính đang mở. */
  tab: RadioInspectorTab;
  /** Mở nhóm thuộc tính. */
  setTab: (tab: RadioInspectorTab) => void;
  /** Dữ liệu biên tập. */
  editor: WorkbenchEditorBundle;
}

/**
 * Ô ghi chú cho đoạn đang chọn, hoặc lý do chưa ghi chú được.
 *
 * @param props - Đoạn, điều kiện, ghi chú và việc gõ.
 * @returns Ô ghi chú hoặc dòng lý do.
 */
function NoteField({ segment, canReturn, note, onNoteChange }: { segment: WorkbenchSegment; canReturn: boolean; note: string; onNoteChange: (segmentIndex: number, text: string) => void }) {
  const availability = noteAvailability({ canReturn, hasTimecode: segment.hasTimecode });
  if (!availability.isEnabled) return <p className="wb-empty">{availability.reason}</p>;

  return (
    <label className="wb-f">
      <span>Ghi chú cho đoạn này</span>
      <textarea value={note} rows={NOTE_ROWS} placeholder={NOTE_PLACEHOLDER} onChange={(event) => onNoteChange(segment.index, event.target.value)} />
      <span className="wb-t3">Gửi kèm mốc giờ khi bấm Trả về.</span>
    </label>
  );
}

/**
 * Phần chỉnh sửa của Chuyện đời: nhóm thuộc tính của đoạn và nút Nhờ AI sửa.
 *
 * @param props - Công cụ, đoạn và câu đang chọn.
 * @returns Bảng thuộc tính, null khi đoạn không có trong mô hình biên tập.
 */
function EditorFields({ tools, segmentIndex, cueIndex, scene, onSelectCue, onFilterScene }: { tools: EditorTools; segmentIndex: number; cueIndex: number | undefined; scene: string | null; onSelectCue: (cueIndex: number) => void; onFilterScene: (scene: string) => void }) {
  const { draft, tab, setTab, editor } = tools;
  const { model, history, editRestriction } = editor;
  const segment: RadioEditorSegment | undefined = model.segments.find((item) => item.index === segmentIndex);
  if (!segment) return null;

  const segmentCues = model.cues.filter((item) => item.segmentIndex === segmentIndex);
  const cue: RadioEditorCue | undefined = segmentCues.find((item) => item.index === cueIndex) ?? segmentCues[0];
  const save = (change: RadioEditorChange) => draft.run(() => saveRadioEdit({ ...draft.draft, segmentIndex, change }), "Đã lưu chỉnh sửa.");
  const hasCue = Boolean(cue);
  const canSuggest = !model.lifeScenes && !editRestriction && hasCue && !draft.busy;

  return (
    <div className="wb-legacy">
      {!model.lifeScenes && <button type="button" className="wb-btn" disabled={!canSuggest} onClick={draft.requestSuggestion}><Sparkles size={ICON_SIZE} aria-hidden="true" />Nhờ AI sửa</button>}
      <RadioInspector
        key={`${segmentIndex}/${cueIndex ?? ""}/${history.revision}`} model={model} segment={segment} cue={cue} revision={history.revision} tab={tab} scene={scene}
        busy={draft.busy || Boolean(editRestriction)} suggestion={draft.suggestionText} onTab={setTab} onFilter={onFilterScene} onSave={save} onCue={onSelectCue}
      />
    </div>
  );
}

/**
 * Tab Đoạn đang chọn: đầu thẻ, nhóm thuộc tính, ghi chú và Phát đoạn này.
 *
 * @param props - Dữ liệu của cột chi tiết và công cụ chỉnh sửa nếu có.
 * @returns Nội dung tab.
 */
function SegmentTab({ props, tools }: { props: InspectorPaneProps; tools: EditorTools | null }) {
  const { segments, cues, selectedSegment, selectedCue, box, notes, hasVideo, onStep, onNoteChange, onPlaySegment } = props;
  const segment = segments.find((item) => item.index === selectedSegment);
  if (!segment) return <p className="wb-empty wb-body">Chưa chọn đoạn nào.</p>;

  const header = segmentHeader({ segment, cues });
  const availability = playSegmentAvailability({ hasVideo, hasTimecode: segment.hasTimecode });
  const pictureStyle = segment.posterUrl ? { backgroundImage: `url(${segment.posterUrl})` } : segment.frame;

  return (
    <div className="wb-body">
      <div className="wb-sh">
        <div className="wb-pic" style={pictureStyle} />
        <div className="wb-who"><b>{header.title}</b><span className="wb-t3">{header.range}</span>{header.retellText && <span className="wb-chip wb-warn"><i />{header.retellText}</span>}{segment.sceneLabel && <span className="wb-chip">{segment.sceneLabel}</span>}</div>
        <div className="wb-nv">
          <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn trước" onClick={() => onStep(-1)}><ChevronLeft size={ICON_SIZE} aria-hidden="true" /></button>
          <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn sau" onClick={() => onStep(1)}><ChevronRight size={ICON_SIZE} aria-hidden="true" /></button>
        </div>
      </div>
      {tools ? <EditorFields tools={tools} segmentIndex={segment.index} cueIndex={selectedCue} scene={props.scene} onSelectCue={props.onSelectCue} onFilterScene={props.onFilterScene} /> : <p className="wb-quote">{segment.label}</p>}
      {!box.discards && <NoteField segment={segment} canReturn={box.canReturn} note={notes[segment.index] ?? ""} onNoteChange={onNoteChange} />}
      <div className="wb-acts">
        <button type="button" className="wb-btn" disabled={!availability.isEnabled} title={availability.reason ?? undefined} onClick={onPlaySegment}>Phát đoạn này</button>
      </div>
    </div>
  );
}

/**
 * Bỏ nút Duyệt khỏi hộp Việc: duyệt chỉ đi qua nút chính ở thanh trên (một đường duyệt).
 *
 * @param box - Hộp Việc của bạn.
 * @returns Hộp Việc không còn nút Duyệt ở chỗ nút chính hoặc nút phụ.
 */
function withoutApprove(box: OwnerBox): OwnerBox {
  const primary = box.primary?.kind === OwnerActionKind.Approve ? null : box.primary;
  const secondary = box.secondary?.kind === OwnerActionKind.Approve ? null : box.secondary;

  return { ...box, primary, secondary };
}

/**
 * Tab Cả video: hộp Việc, lịch sử chỉnh sửa khi mở, rồi QC, tiêu đề và công cụ.
 *
 * @param props - Dữ liệu của cột chi tiết và công cụ chỉnh sửa nếu có.
 * @returns Nội dung tab.
 */
function VideoTab({ props, tools }: { props: InspectorPaneProps; tools: EditorTools | null }) {
  const { videoId, assetId, box, segments, notes, isHistoryOpen, videoPanel } = props;
  const segmentNotes = workbenchSegmentNotes(segments, notes);

  return (
    <div className="wb-body">
      <OwnerBoxView key={`wb-owner-${videoId}`} box={withoutApprove(box)} videoId={videoId} assetId={assetId} notes={segmentNotes} />
      {tools && isHistoryOpen && (
        <EditHistory
          entries={tools.editor.history.entries} canUndo={!tools.editor.editRestriction && !tools.draft.busy && tools.draft.undoable}
          onUndo={() => tools.draft.run(() => undoRadioEdit(tools.draft.draft), "Đã hoàn tác chỉnh sửa cuối.")}
        />
      )}
      <div key={`wb-tools-${videoId}`} className="wb-video-panel">{videoPanel}</div>
    </div>
  );
}

/**
 * Khung hai tab; giữ tab đang mở khi dữ liệu server làm mới.
 *
 * @param props - Dữ liệu của cột chi tiết và công cụ chỉnh sửa nếu có.
 * @returns Cột chi tiết.
 */
function PaneBody({ props, tools }: { props: InspectorPaneProps; tools: EditorTools | null }) {
  const [tab, setTab] = useState<InspectorTab>(defaultInspectorTab({ segmentCount: props.segments.length }));
  const { isHistoryOpen } = props;

  const [wasHistoryOpen, setWasHistoryOpen] = useState(isHistoryOpen);
  if (isHistoryOpen !== wasHistoryOpen) {
    setWasHistoryOpen(isHistoryOpen);
    if (isHistoryOpen) setTab(InspectorTab.Video);
  }

  return (
    <aside className="wb-pane wb-right" aria-label="Chi tiết">
      <div className="wb-seg-t" role="tablist">
        <button type="button" role="tab" aria-selected={tab === InspectorTab.Segment} onClick={() => setTab(InspectorTab.Segment)}>Đoạn đang chọn</button>
        <button type="button" role="tab" aria-selected={tab === InspectorTab.Video} onClick={() => setTab(InspectorTab.Video)}>Cả video</button>
      </div>
      {tools?.draft.message && <p className="wb-note" role="status">{tools.draft.message}</p>}
      <div className="wb-scroll">
        {tab === InspectorTab.Segment ? <SegmentTab props={props} tools={tools} /> : <VideoTab props={props} tools={tools} />}
      </div>
    </aside>
  );
}

/**
 * Phần có dùng bản nháp của Chuyện đời: chỉ dựng khi có dữ liệu biên tập.
 *
 * @param props - Dữ liệu của cột chi tiết kèm dữ liệu biên tập.
 * @returns Cột chi tiết có công cụ chỉnh sửa.
 */
function EditorPane({ props, editor }: { props: InspectorPaneProps; editor: WorkbenchEditorBundle }) {
  const [tab, setTab] = useState<RadioInspectorTab>(RadioEditKind.Caption);
  const { model, history, job } = editor;
  const segmentCues = model.cues.filter((item) => item.segmentIndex === props.selectedSegment);
  const cue = segmentCues.find((item) => item.index === props.selectedCue) ?? segmentCues[0];
  const segment = model.segments.find((item) => item.index === props.selectedSegment);
  const draft = useRadioDraft({ model, history, job, segment, cue, openCaption: () => setTab(RadioEditKind.Caption) });

  return <PaneBody props={props} tools={{ draft, tab, setTab, editor }} />;
}

/**
 * Cột chi tiết bên phải: tab Đoạn đang chọn và tab Cả video.
 *
 * @remarks
 * Mọi việc ghi đi qua đúng server action cũ; cột này chỉ chọn thứ hiển thị. Ghi chú đoạn nằm ở vỏ xưởng nên không mất khi làm mới hoặc đổi tab.
 *
 * @param props - Dữ liệu và việc của cột chi tiết.
 * @returns Cột chi tiết 352px.
 */
export function InspectorPane(props: InspectorPaneProps) {
  if (props.editor) return <EditorPane props={props} editor={props.editor} />;

  return <PaneBody props={props} tools={null} />;
}
