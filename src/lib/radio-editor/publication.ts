import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { RadioMediaFile } from "./enums/RadioMediaFile.enum";
import type { RadioEditorModel } from "./types";
import type { videos } from "@/db/schema";

/** Bản xuất hiện tại và metadata của chính video đó. */
type PublicationAsset = Pick<typeof videos.$inferSelect, "assets" | "meta">;

/** Bản RADIO cũ lưu cặp file hình và giọng cùng job trước khi có cờ duyệt. */
export function requiresEditorApproval({ assets, meta }: PublicationAsset): boolean {
  const assetId = assets[RadioMediaFile.Long];
  if (!assetId) return false;
  if (meta?.editorApprovalAssetId === assetId) return true;
  if (meta?.editorApprovedAssetId === assetId) return false;

  const belongsToRadioJob = ([file, id]: [string, number]) => {
    if (id !== assetId) return false;

    const job = /^edit-export-(\d+)-[a-f0-9]{32}\.mp4$/u.exec(file);

    return Boolean(job && assets[`edit-voice-${job[1]}.m4a`]);
  };

  return Object.entries(assets).some(belongsToRadioJob);
}

/** Cả model hiển thị lẫn giao dịch ghi xét trạng thái của video đang phát. */
export function radioEditRestriction(video: Pick<typeof videos.$inferSelect, "status" | "uploadStatus" | "youtubeVideoId" | "meta">) {
  if (video.youtubeVideoId || video.status === "published") return "Video đã đăng lên YouTube.";
  if (video.uploadStatus === "uploading") return "Video đang tải lên YouTube.";
  if (video.uploadStatus === "scheduled" || video.meta?.renderPublicationPending) return "Video đang chờ đăng lên YouTube.";
  if (video.status === "rendering") return "Video đang dựng.";

  return null;
}

/** Nút sửa và action cùng yêu cầu một timeline đã xác nhận và video được phép sửa. */
export function radioDraftRestriction(source: Pick<RadioEditorModel, "editable" | "readOnlyReason">) {
  if (source.editable) return null;

  return source.readOnlyReason ?? "Video thiếu timeline khớp bản xuất.";
}

/** Snapshot RADIO cũ thiếu lifeScenes. Video ảnh cảnh trước migration có định dạng null. */
export function matchesEditorFormat(format: VisualFormat | null, source: Pick<RadioEditorModel, "lifeScenes">) {
  const isRadio = format === VisualFormat.RADIO;

  return source.lifeScenes ? !isRadio : isRadio;
}
