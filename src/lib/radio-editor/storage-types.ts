import type { SceneFraming, SceneMotion } from "./enums/SceneCamera.enum";
import type { RadioEditKind } from "./enums/RadioEditKind.enum";

/** Chỉ lưu ID thư viện và tên asset đã xác thực trên máy chủ. */
export type RadioEditorChange =
  | { kind: `${RadioEditKind.Camera}`; framing: SceneFraming; motion: SceneMotion }
  | { kind: `${RadioEditKind.Clip}`; clipId: number }
  | { kind: `${RadioEditKind.Caption}` | `${RadioEditKind.Speech}`; cueIndex: number; text: string }
  | { kind: `${RadioEditKind.Portrait}`; assetName: string }
  | { kind: `${RadioEditKind.Redraw}` };

/** Revision tăng độc lập cho mỗi video, kể cả khi bản dựng nguồn thay đổi. */
export interface RadioDraftVersion {
  /** Video sở hữu bản nháp. */
  videoId: number;
  /** Phiên bản tuần tự của lịch sử video. */
  revision: number;
  /** ID bản xuất gốc, null khi chưa dựng. */
  sourceAssetId: number | null;
}

/** Chỉ số đoạn và câu bắt đầu từ 0 trên timeline của bản nguồn. */
export interface RadioSaveRequest extends RadioDraftVersion {
  /** Vị trí đoạn trong bản nguồn. */
  segmentIndex: number;
  /** Giá trị mới được người dùng chấp nhận. */
  change: RadioEditorChange;
}

/** Câu được đề nghị viết lại trên phiên bản đang mở. */
export interface RadioSuggestionRequest extends RadioDraftVersion {
  /** Vị trí đoạn trong bản nguồn. */
  segmentIndex: number;
  /** Vị trí câu trong toàn bộ timeline. */
  cueIndex: number;
}

/** Hoàn tác ghi thêm một dòng, giữ nguyên thao tác và tác giả ban đầu. */
export interface RadioEditEntry {
  /** Phiên bản tuần tự của lịch sử video. */
  revision: number;
  /** ID bản xuất gốc, null khi chưa dựng. */
  sourceAssetId: number | null;
  /** Vị trí đoạn trong bản nguồn. */
  segmentIndex: number;
  /** Giá trị mới được người dùng chấp nhận. */
  change: RadioEditorChange;
  /** Tài khoản studio thực hiện thao tác. */
  actor: string;
  /** Thời điểm ghi thay đổi theo ISO 8601. */
  createdAt: string;
  /** Revision bị hoàn tác, null với thao tác chỉnh. */
  undoRevision: number | null;
}

/** Loại bỏ các thao tác đã hoàn tác, phát lại phần còn hiệu lực từ cũ đến mới. */
export function resolveRadioChanges(entries: readonly RadioEditEntry[]): RadioEditEntry[] {
  const undoTargets = entries.map(entry => entry.undoRevision);
  const undone = new Set(undoTargets);
  const active = entries.filter(entry => entry.undoRevision === null && !undone.has(entry.revision));
  active.sort((left, right) => left.revision - right.revision);

  return active;
}
