"use server";

import { z } from "zod";
import { publishReviewedVideoAction, type ActionState } from "@/app/actions";
import { approveVideo } from "@/app/studio/actions";
import { EDITOR_DESK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { readEditorDesk } from "@/lib/radio-editor/desk";
import { EditorPublishKind } from "@/lib/radio-editor/enums/EditorPublishKind.enum";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Yêu cầu duyệt hoặc đăng đúng bản xuất chủ kênh đang xem. */
const reviewRequestSchema = z.strictObject({
  videoId: z.int().positive(),
  assetId: z.int().positive(),
  kind: z.enum(EditorPublishKind),
});

/** Duyệt hoặc đăng bản đang xem; chủ kênh bấm, không có đường tự đăng. */
export async function reviewRadioExport(request: z.input<typeof reviewRequestSchema>): Promise<ActionState> {
  if (!await isStudioAuthorized()) return { error: EDITOR_DESK_MESSAGE.unauthorized };

  const { videoId, assetId, kind } = reviewRequestSchema.parse(request);
  const desk = await readEditorDesk(videoId);
  if (!desk) return { error: EDITOR_DESK_MESSAGE.videoNotFound };
  if (desk.legacyDraftOps > 0) return { error: EDITOR_DESK_MESSAGE.legacyDraft };
  if (kind === EditorPublishKind.Approve) return approveVideo(videoId, assetId);

  return publishReviewedVideoAction({ videoId, reviewedAssetId: assetId });
}
