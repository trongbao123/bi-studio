"use server";

import { revalidatePath } from "next/cache";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";
import { z } from "zod";
import { enqueueRadioSuggestion, persistRadioEdit, revertRadioEdit } from "@/lib/radio-editor/storage";
import { readRadioSuggestion } from "@/lib/radio-editor/storage-suggestion";
import { RadioEditConflict } from "@/lib/radio-editor/storage-error";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Số ký tự tối đa cho một câu. */
const MAX_LINE_CHARACTERS = 2000;
/** Giới hạn độ dài tên file trong Release. */
const MAX_ASSET_NAME = 255;
/** Chỉ số tính từ 0. */
const index = z.int().nonnegative();
/** Định danh bản ghi hoặc asset Release. */
const identifier = z.int().positive();
/** Phiên bản mà người dùng đang xem. */
const versionSchema = z.object({
  videoId: identifier, revision: index, sourceAssetId: identifier.nullable(),
});
/** Một câu dùng được cho cả phụ đề và lời đọc. */
const line = z.string().trim().min(1).max(MAX_LINE_CHARACTERS);
/** Các thao tác chấp nhận tại biên server. */
const editSchema = versionSchema.extend({
  segmentIndex: index,
  change: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal(RadioEditKind.Clip), clipId: identifier }),
    z.object({ kind: z.literal(RadioEditKind.Caption), cueIndex: index, text: line }),
    z.object({ kind: z.literal(RadioEditKind.Speech), cueIndex: index, text: line }),
    z.object({ kind: z.literal(RadioEditKind.Portrait), assetName: z.string().min(1).max(MAX_ASSET_NAME) }),
    z.object({ kind: z.literal(RadioEditKind.Redraw) }),
  ]),
});
/** Định danh câu cần gợi ý. */
const suggestionSchema = versionSchema.extend({ segmentIndex: index, cueIndex: index });

/** Mỗi server action tự kiểm phiên trước cả bước kiểm dữ liệu. */
async function authorizeEditor() {
  if (!await isStudioAuthorized()) throw new Error("Cần đăng nhập Studio.");
}

/** Giữ thông báo xung đột có chủ đích và che lỗi SQL/HTTP chứa thông tin kết nối. */
function failAction(error: unknown, message: string): never {
  if (error instanceof RadioEditConflict) throw error;

  throw new Error(message);
}

/** Lỗi an toàn cho cả lúc tạo job lẫn đọc kết quả. */
const SUGGESTION_FAILED = "Chưa thể lấy gợi ý từ AI.";

/** Kiểm đầu vào và tư cách chủ kênh tại biên ghi lịch sử. */
export async function saveRadioEdit(requestedEdit: unknown): Promise<void> {
  await authorizeEditor();
  const edit = editSchema.safeParse(requestedEdit);
  if (!edit.success) throw new Error("Thay đổi không hợp lệ.");

  try {
    await persistRadioEdit(edit.data);
  } catch (error) {
    failAction(error, "Chưa thể lưu thay đổi.");
  }
  revalidatePath(`/videos/${edit.data.videoId}/edit`);
}

/** Hoàn tác trên revision mà người dùng đã xem. */
export async function undoRadioEdit(viewedVersion: unknown): Promise<void> {
  await authorizeEditor();
  const version = versionSchema.safeParse(viewedVersion);
  if (!version.success) throw new Error("Phiên bản chỉnh sửa không hợp lệ.");

  try {
    await revertRadioEdit(version.data);
  } catch (error) {
    failAction(error, "Chưa thể hoàn tác.");
  }
  revalidatePath(`/videos/${version.data.videoId}/edit`);
}

/** Gợi ý chỉ chứa câu mới, người dùng tự chọn có lưu hay không. */
export async function requestRadioSuggestion(selectedLine: unknown): Promise<number> {
  await authorizeEditor();
  const selection = suggestionSchema.safeParse(selectedLine);
  if (!selection.success) throw new Error("Câu đã chọn không hợp lệ.");

  try {
    const jobId = await enqueueRadioSuggestion(selection.data);

    return jobId;
  } catch (error) {
    failAction(error, SUGGESTION_FAILED);
  }
}


/** Mỗi lần kiểm tra tiến độ xác minh quyền và giới hạn truy vấn trong video được chọn. */
export async function pollRadioSuggestion(requestedJob: unknown): Promise<string | null> {
  await authorizeEditor();
  const schema = z.object({ videoId: identifier, jobId: identifier });
  const selection = schema.safeParse(requestedJob);
  if (!selection.success) throw new Error("Lượt gợi ý không hợp lệ.");

  try {
    const suggestion = await readRadioSuggestion(selection.data);
    if (suggestion === null) return null;

    const validated = line.parse(suggestion);

    return validated;
  } catch (error) {
    failAction(error, SUGGESTION_FAILED);
  }
}
