import { Download } from "lucide-react";
import { ExportReviewWorkspace } from "@/components/crew/export-review-workspace";
import { editorSceneMedia } from "@/lib/crew/editor-media";
import { EDITOR_DESK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { DOWNLOAD_FILE_NAME } from "./constants/workbench.constant";
import type { WorkbenchEditorBundle } from "./load-workbench";

/** Cỡ biểu tượng trên nút tải về. */
const ICON_SIZE = 15;

/**
 * Vùng giữa của xưởng khi Chuyện đời chưa có đoạn nào: báo rõ, vẫn cho xem và tải bản đã xuất.
 *
 * @param props - Gói dữ liệu biên tập của video.
 * @returns Thông báo, nút tải về và bản xem bản đã xuất nếu có.
 */
export function NoSource({ editor }: { editor: WorkbenchEditorBundle }) {
  const { model, desk, assets } = editor;
  const { videoId, currentAssetId, readOnlyReason } = model;
  const { downloadUrl } = desk;
  const media = editorSceneMedia({ videoId, assets });

  return (
    <div className="wb-no-source">
      <section className="glass space-y-2 rounded-xl p-4">
        <h2 className="text-base font-semibold">{EDITOR_DESK_MESSAGE.noSourceTitle}</h2>
        <p className="text-base text-muted">{readOnlyReason ?? EDITOR_DESK_MESSAGE.noSourceHint}</p>
        {downloadUrl && (
          <a href={downloadUrl} download={DOWNLOAD_FILE_NAME} className="btn-secondary inline-flex items-center gap-2"><Download size={ICON_SIZE} />Tải về bản dài</a>
        )}
      </section>
      {currentAssetId !== null && downloadUrl !== null && <ExportReviewWorkspace key={currentAssetId} url={downloadUrl} assetId={currentAssetId} media={media} />}
    </div>
  );
}
