"use server";

import { z } from "zod";
import { publishReviewedVideoAction, type ActionState } from "@/app/actions";
import { approveVideo } from "@/app/studio/actions";
import { EDITOR_BLOCK_MESSAGE, EDITOR_DESK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { readEditorDesk } from "@/lib/radio-editor/desk";
import { editorPublishDecision, editorPublishFactsOf } from "@/lib/radio-editor/desk-policy";
import { EditorPublishKind } from "@/lib/radio-editor/enums/EditorPublishKind.enum";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { readRadioExportStatus } from "@/lib/radio-editor/export";
import { loadRadioEditor } from "@/lib/radio-editor/read";
import { readRadioHistory } from "@/lib/radio-editor/storage";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Yêu cầu duyệt hoặc đăng đúng bản xuất chủ kênh đang xem. */
const reviewRequestSchema = z.strictObject({
  videoId: z.int().positive(),
  assetId: z.int().positive(),
  kind: z.enum(EditorPublishKind),
  thumbnailAssetId: z.int().positive().optional(),
});

/** Lý do từ chối khi quyết định hiện tại khác điều chủ kênh thấy lúc bấm; null khi được phép. */
async function refusalOf(request: z.output<typeof reviewRequestSchema>): Promise<string | null> {
  const { videoId, assetId, kind } = request;
  const [history, job, desk] = await Promise.all([readRadioHistory(videoId), readRadioExportStatus(videoId), readEditorDesk(videoId)]);
  const model = await loadRadioEditor(videoId, history.entries);
  if (!desk || !model) return EDITOR_DESK_MESSAGE.videoNotFound;

  const activeJob = job?.status === RadioJobStatus.Queued || job?.status === RadioJobStatus.Running;
  const facts = editorPublishFactsOf({ desk, currentAssetId: model.currentAssetId, hasExportChanges: Boolean(model.hasExportChanges), activeJob });
  const decision = editorPublishDecision(facts);
  if (decision.block) return EDITOR_BLOCK_MESSAGE[decision.block];

  const isSameAction = decision.kind === kind && model.currentAssetId === assetId;

  if (!isSameAction) return `${EDITOR_DESK_MESSAGE.staleExportTitle}. ${EDITOR_DESK_MESSAGE.staleExportHint}`;

  const isViewedCover = (desk.assets["thumbnail.jpg"] ?? null) === (request.thumbnailAssetId ?? null);

  return isViewedCover ? null : EDITOR_DESK_MESSAGE.staleCover;
}

/** Duyệt hoặc đăng bản đang xem; chủ kênh bấm, không có đường tự đăng. */
export async function reviewRadioExport(request: z.input<typeof reviewRequestSchema>): Promise<ActionState> {
  if (!await isStudioAuthorized()) return { error: EDITOR_DESK_MESSAGE.unauthorized };

  const parsed = reviewRequestSchema.parse(request);
  const refusal = await refusalOf(parsed);
  if (refusal) return { error: refusal };

  const { videoId, assetId, kind, thumbnailAssetId } = parsed;
  const reviewedThumbnailId = thumbnailAssetId ?? null;

  if (kind === EditorPublishKind.Approve) return approveVideo({ videoId, reviewedAssetId: assetId, reviewedThumbnailId });

  return publishReviewedVideoAction({ videoId, reviewedAssetId: assetId });
}
