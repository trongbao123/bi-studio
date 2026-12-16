import { LIFE_SPEECH_RESTRICTION } from "./constants/scene-label.constant";
import { validateRadioSpeech } from "./speech";
import { matchesEditorFormat, radioEditRestriction, radioDraftRestriction } from "./publication";
import { dispatchRadioSuggestion, recordRadioSuggestion } from "./storage-suggestion";
import { RadioEditConflict } from "./storage-error";
import { RadioEditKind } from "./enums/RadioEditKind.enum";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { radioClips, radioEditHistory, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { RadioImportStatus } from "@/lib/radio-library-types";
import { longAssetIdOf } from "@/lib/video-review";
import { loadRadioEditorSource } from "./read";
import {
  resolveRadioChanges, type RadioDraftVersion, type RadioEditEntry,
  type RadioSaveRequest, type RadioSuggestionRequest,
} from "./storage-types";

/** Kết nối đã giữ giao dịch hoặc pool đọc lịch sử. */
type Connection = ReturnType<typeof db>;
/** Timeline RADIO đã kiểm từ bản ghi gốc. */
type Source = NonNullable<Awaited<ReturnType<typeof loadRadioEditorSource>>>;

/** Người dùng phải mở lại timeline khi bản dựng đã đổi. */
const SOURCE_CHANGED = "Bản nguồn đã thay đổi. Hãy tải lại trang.";
/** Tránh ghi đè thao tác từ tab Studio khác. */
const DRAFT_CHANGED = "Bản nháp đã thay đổi. Hãy tải lại trang trước khi chỉnh tiếp.";

/** Đọc từ revision mới nhất, có thể dùng chung giao dịch với lượt xếp job. */
export async function readRadioHistory(videoId: number, connection = db()) {
  const rows = await connection.select().from(radioEditHistory).where(eq(radioEditHistory.videoId, videoId))
    .orderBy(desc(radioEditHistory.revision));
  const entries: RadioEditEntry[] = rows.map(({ createdAt, revision, sourceAssetId, segmentIndex, change, actor, undoRevision }) => ({
    createdAt: createdAt.toISOString(), revision, sourceAssetId, segmentIndex, change, actor, undoRevision,
  }));
  const revision = entries[0]?.revision ?? 0;

  return { revision, entries };
}

/** Bản nguồn được giữ qua các lần xuất từ editor và đổi khi có lượt dựng độc lập. */
async function loadExpectedSource(version: RadioDraftVersion) {
  const source = await loadRadioEditorSource(version.videoId);
  if (!source || source.sourceAssetId !== version.sourceAssetId) throw new RadioEditConflict(SOURCE_CHANGED);

  const restriction = radioDraftRestriction(source);
  if (restriction) throw new RadioEditConflict(restriction);

  return source;
}

/** Bản đã đọc trước giao dịch và phiên bản mà trình duyệt đã thấy. */
interface LockedDraftRequest {
  /** Kết nối giữ khóa cho đến khi ghi xong. */
  connection: Connection;
  /** Timeline nguồn đã kiểm trước giao dịch. */
  source: Source;
  /** Revision của người dùng. */
  version: RadioDraftVersion;
}

/** Khóa video trước khi đọc revision để hai tab không thể cấp cùng một số. */
async function lockDraft(request: LockedDraftRequest) {
  const { version, connection, source } = request;
  const [video] = await connection.select()
    .from(videos).where(eq(videos.id, version.videoId)).for("update");
  const sameSource = video && matchesEditorFormat(video.visualFormat, source) && longAssetIdOf(video.assets) === source.currentAssetId;
  if (!sameSource) {
    throw new RadioEditConflict(SOURCE_CHANGED);
  }

  const restriction = radioEditRestriction(video);
  if (restriction) throw new RadioEditConflict(restriction);

  const history = await readRadioHistory(version.videoId, connection);
  if (history.revision !== version.revision) throw new RadioEditConflict(DRAFT_CHANGED);

  return history;
}

/** Vị trí câu trong bản dựng nguồn được chọn. */
interface SourceCueSelection {
  /** Timeline nguồn chứa bằng chứng liên kết câu và đoạn. */
  source: Source;
  /** Vị trí đoạn đã chọn. */
  segmentIndex: number;
  /** Vị trí câu toàn video. */
  cueIndex: number;
}

/** Kiểm câu theo vị trí toàn video và chủ sở hữu đoạn trong bản nguồn. */
function findSourceCue(request: SourceCueSelection) {
  const cue = request.source.cues.find(item => item.index === request.cueIndex);
  if (!cue || cue.segmentIndex !== request.segmentIndex) throw new RadioEditConflict("Câu đã chọn không thuộc đoạn này.");

  return cue;
}

/** Một file chân dung phải thuộc release của video đang chỉnh. */
function validateSelection(source: Source, edit: RadioSaveRequest) {
  const { change, segmentIndex } = edit;
  const segment = source.segments.find(item => item.index === segmentIndex);
  if (!segment) throw new RadioEditConflict("Đoạn đã chọn không tồn tại.");

  if (source.lifeScenes && change.kind === RadioEditKind.Speech) {
    throw new RadioEditConflict(LIFE_SPEECH_RESTRICTION);
  }

  const hasCameraImage = source.lifeScenes && Boolean(segment.portraitFile);
  if (change.kind === RadioEditKind.Camera && !hasCameraImage) {
    throw new RadioEditConflict("Thiếu ảnh cảnh gốc để dựng máy quay.");
  }

  const needsRadioLayer = change.kind === RadioEditKind.Redraw || change.kind === RadioEditKind.Clip;
  if (source.lifeScenes && needsRadioLayer) {
    throw new RadioEditConflict("Hãy chọn ảnh cảnh từ Release của video.");
  }
  if (change.kind === RadioEditKind.Caption || change.kind === RadioEditKind.Speech) {
    const cue = findSourceCue({ source, segmentIndex, cueIndex: change.cueIndex });
    if (change.kind === RadioEditKind.Speech) validateRadioSpeech(change.text, cue.end - cue.start);
  }
  if (change.kind === RadioEditKind.Portrait && !source.portraits.some(portrait => portrait.file === change.assetName)) {
    throw new RadioEditConflict("Chân dung đã chọn không thuộc video này.");
  }
}

/** Lưu đúng phiên bản người dùng đã mở. Chỉ định danh tài khoản studio được ghi vào lịch sử. */
export async function persistRadioEdit(edit: RadioSaveRequest) {
  const source = await loadExpectedSource(edit);
  validateSelection(source, edit);
  await withReservedTransaction(async connection => {
    await lockDraft({ connection, source, version: edit });
    if (edit.change.kind === RadioEditKind.Clip) {
      const [available] = await connection.select({ id: radioClips.id }).from(radioClips).where(and(
        eq(radioClips.id, edit.change.clipId), eq(radioClips.disabled, false), eq(radioClips.status, RadioImportStatus.Ready),
      )).for("share");
      if (!available) throw new RadioEditConflict("Clip đã bị tắt hoặc chưa sẵn sàng.");
    }
    const actor = process.env.ADMIN_USER || "Chủ kênh";
    await connection.insert(radioEditHistory).values({
      ...edit, revision: edit.revision + 1, actor,
    });
  });
}

/** Hoàn tác thay đổi gần nhất còn hiệu lực của chính bản nguồn này. */
export async function revertRadioEdit(version: RadioDraftVersion) {
  const source = await loadExpectedSource(version);
  await withReservedTransaction(async connection => {
    const { entries } = await lockDraft({ connection, source, version });
    const sameSource = entries.filter(entry => entry.sourceAssetId === version.sourceAssetId);
    const target = resolveRadioChanges(sameSource).at(-1);
    if (!target) throw new RadioEditConflict("Chưa có thay đổi để hoàn tác.");

    const actor = process.env.ADMIN_USER || "Chủ kênh";
    await connection.insert(radioEditHistory).values({
      ...version, revision: version.revision + 1, segmentIndex: target.segmentIndex,
      change: target.change, actor, undoRevision: target.revision,
    });
  });
}

/** AI đọc câu đang hiệu lực. Chỉ thao tác lưu sau khi người dùng chấp nhận mới tạo revision. */
export async function enqueueRadioSuggestion(request: RadioSuggestionRequest) {
  const source = await loadExpectedSource(request);
  if (source.lifeScenes) {
    throw new RadioEditConflict(LIFE_SPEECH_RESTRICTION);
  }
  const cue = findSourceCue({ source, segmentIndex: request.segmentIndex, cueIndex: request.cueIndex });
  const job = await withReservedTransaction(async connection => {
    const history = await lockDraft({ version: request, connection, source });
    const sameSource = history.entries.filter(entry => entry.sourceAssetId === request.sourceAssetId);
    const active = resolveRadioChanges(sameSource);
    const latest = active.reverse().find(({ change }) => change.kind === RadioEditKind.Speech && change.cueIndex === cue.index);
    const speech = latest?.change.kind === RadioEditKind.Speech ? latest.change.text : cue.speechText;
    const snapshot = { ...request, speech, cueSeconds: cue.end - cue.start };

    return recordRadioSuggestion(connection, snapshot);
  });
  if (job.dispatch) await dispatchRadioSuggestion(job.jobId);

  return job.jobId;
}
