import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { approveVideo } from "@/app/studio/actions";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { useWorkbenchActions } from "./use-workbench-actions";

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), useTransition: () => [false, (action: () => Promise<unknown>) => void action()] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions", () => ({ rerenderAction: vi.fn(), retryPublishAction: vi.fn() }));
vi.mock("@/app/studio/actions", () => ({ approveVideo: vi.fn(async () => ({ ok: "Đã duyệt." })), returnVideo: vi.fn(), returnVideoWithNotes: vi.fn() }));
vi.mock("../web-text-actions", () => ({ webTextFallbackAction: vi.fn() }));
vi.mock("../edit/export-action", () => ({ queueRadioExport: vi.fn() }));
vi.mock("../edit/publish-action", () => ({ reviewRadioExport: vi.fn() }));

/** Component chỉ để gọi hook và bấm Duyệt ngay trong lượt dựng. */
function ApproveProbe() {
  const { handlers } = useWorkbenchActions({ videoId: 12, assetId: 81, thumbnailId: 22, editor: null });
  handlers.owner[OwnerActionKind.Approve]();

  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useWorkbenchActions", () => {
  it("AC-12 [YC-3] Duyệt ở thanh trên gửi đúng id bìa đang xem", () => {
    renderToStaticMarkup(createElement(ApproveProbe));

    expect(approveVideo).toHaveBeenCalledWith({ videoId: 12, reviewedAssetId: 81, reviewedThumbnailId: 22 });
  });
});
