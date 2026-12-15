import { RadioEditKind } from "./enums/RadioEditKind.enum";
import { projectRadioEdits } from "./model";
import { resolveRadioChanges, type RadioEditEntry } from "./storage-types";
import type { RadioEditorModel, RadioEditorCue, RadioEditorSegment } from "./types";

/** Cửa sổ thay đổi giữa bản đã xuất và bản nháp được chọn. */
interface RadioDirtyWindow {
  /** Bản sửa đã áp vào video hiện tại. */
  afterRevision: number;
  /** Gồm cả thao tác hoàn tác. */
  entries: readonly { revision: number; segmentIndex: number; change?: { cueIndex?: number; kind?: string } }[];
  /** Câu có thể vắt sang đoạn tiếp theo. */
  cues?: readonly { index: number; start: number; end: number }[];
  /** Các mốc cảnh đã được ghi khi dựng bản gốc. */
  segments?: readonly { index: number; start: number; end: number }[];
}

/** Mỗi đoạn chỉ dựng một lần cho mọi thay đổi kể từ lần xuất thành công. */
export function dirtyRadioSegments({ entries, afterRevision, cues = [], segments = [] }: RadioDirtyWindow): number[] {
  const updated = entries.filter(entry => entry.revision > afterRevision);
  const updatedIndices = updated.map(entry => entry.segmentIndex);
  const cueEntries = cues.map(cue => [cue.index, cue] as const);
  const indices = new Set(updatedIndices);
  const byIndex = new Map(cueEntries);
  for (const edit of updated) {
    const cueIndex = edit.change?.cueIndex;
    if (cueIndex === undefined) {
      continue;
    }

    const cue = byIndex.get(cueIndex);
    if (!cue) {
      continue;
    }

    for (const segment of segments) {
      if (segment.start < cue.end && segment.end > cue.start) indices.add(segment.index);
    }
  }
  const ordered = [...indices].sort((first, second) => first - second);

  return ordered;
}

/** So sánh bản đang phát với nháp cuối cùng; thao tác sửa rồi hoàn tác có thể triệt tiêu nhau. */
export function changedRadioSegments({ source, entries, afterRevision }: ExportComparison) {
  const previous = entries.filter(entry => entry.revision <= afterRevision);
  const before = projectRadioEdits({ source, entries: previous, renderedRevision: afterRevision });
  const after = projectRadioEdits({ source, entries, renderedRevision: afterRevision });
  const indexedCues = before.cues.map(cue => [cue.index, cue] as const);
  const oldCues = new Map(indexedCues);
  const hasChangedText = (cue: RadioEditorCue) => {
    const old = oldCues.get(cue.index);

    const changed = old?.text !== cue.text || old.speechText !== cue.speechText;

    return changed;
  };
  const changedCues = after.cues.filter(hasChangedText);
  const oldPortraits = redrawRevisions(previous);
  const newPortraits = redrawRevisions(entries);
  const affected = dirtyRadioSegments({ entries, afterRevision, cues: source.cues, segments: source.segments });
  const candidates = new Set(affected);
  const needsRender = (segment: RadioEditorSegment, index: number) => {
    if (!candidates.has(segment.index)) {
      return false;
    }

    const old = before.segments[index];
    const changedVisual = old.clipId !== segment.clipId || old.portraitFile !== segment.portraitFile || oldPortraits.get(segment.index) !== newPortraits.get(segment.index);
    const changedCue = changedCues.some(cue => cue.start < segment.end && cue.end > segment.start);

    return changedVisual || changedCue;
  };
  const changed = after.segments.filter(needsRender);
  const indices = changed.map(segment => segment.index);

  return indices;
}

/** Hai yêu cầu vẽ lại có thể đều chưa có tên ảnh trên Release. */
function redrawRevisions(entries: readonly RadioEditEntry[]) {
  const revisions = new Map<number, number>();
  for (const entry of resolveRadioChanges(entries)) {
    if (entry.change.kind === RadioEditKind.Redraw) revisions.set(entry.segmentIndex, entry.revision);
    if (entry.change.kind === RadioEditKind.Portrait) revisions.delete(entry.segmentIndex);
  }

  return revisions;
}

/** Timeline gốc và lịch sử của riêng generation đang xuất. */
interface ExportComparison {
  /** Nguồn chưa phát lại thay đổi. */
  source: RadioEditorModel;
  /** Các revision đã được xác thực cho nguồn này. */
  entries: readonly RadioEditEntry[];
  /** Revision của bản người dùng đang xem. */
  afterRevision: number;
}
