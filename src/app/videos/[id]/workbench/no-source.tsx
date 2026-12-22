import { Clapperboard, Download } from "lucide-react";
import { ExportReviewWorkspace } from "@/components/crew/export-review-workspace";
import { editorSceneMedia } from "@/lib/crew/editor-media";
import { EDITOR_DESK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { DOWNLOAD_FILE_NAME, NO_SOURCE_ICON_SIZE, NO_SOURCE_NEXT_STEPS } from "./constants/workbench.constant";
import type { WorkbenchEditorBundle } from "./load-workbench";

/** Cỡ biểu tượng trên nút tải về. */
const ICON_SIZE = 15;

/**
 * Vùng giữa của xưởng khi Chuyện đời chưa có đoạn nào: báo rõ, vẫn cho xem và tải bản đã xuất.
 *
 * @param props - Gói dữ liệu biên tập của video.
 * @returns Khung trống kèm lý do và ba bước kế tiếp, nút tải phụ và bản xem bản đã xuất nếu có.
 */
export function NoSource({ editor }: { editor: WorkbenchEditorBundle }) {
  const { model, desk, assets } = editor;
  const { videoId, currentAssetId, readOnlyReason } = model;
  const { downloadUrl } = desk;
  const media = editorSceneMedia({ videoId, assets });

  return (
    <div className="wb-no-source">
      <section className="wb-empty-frame" aria-label={EDITOR_DESK_MESSAGE.noSourceTitle}>
        <div className="wb-empty-box">
          <span className="wb-empty-icon" aria-hidden="true"><Clapperboard size={NO_SOURCE_ICON_SIZE} /></span>
          <h2 className="wb-empty-title">{EDITOR_DESK_MESSAGE.noSourceTitle}</h2>
          <p className="wb-empty-reason">{readOnlyReason ?? EDITOR_DESK_MESSAGE.noSourceHint}</p>
          <ol className="wb-next">
            {NO_SOURCE_NEXT_STEPS.map((step) => <li key={step}>{step}</li>)}
          </ol>
          {downloadUrl && (
            <a href={downloadUrl} download={DOWNLOAD_FILE_NAME} className="wb-btn wb-ghost"><Download size={ICON_SIZE} aria-hidden="true" />Tải về bản dài</a>
          )}
        </div>
      </section>
      {currentAssetId !== null && downloadUrl !== null && <ExportReviewWorkspace key={currentAssetId} url={downloadUrl} assetId={currentAssetId} media={media} />}
    </div>
  );
}
