import { beforeEach, describe, expect, it, vi } from "vitest";
import { rerenderAction, retryPublishAction } from "@/app/actions";
import { approveVideo } from "@/app/studio/actions";
import { OwnerActionKind } from "./enums/OwnerActionKind.enum";
import { buildOwnerHandlers } from "./owner-actions";

vi.mock("@/app/actions", () => ({ rerenderAction: vi.fn(async () => ({ ok: "Đã xếp hàng dựng." })), retryPublishAction: vi.fn(async () => ({ ok: "Đã đăng lại." })) }));
vi.mock("@/app/studio/actions", () => ({ approveVideo: vi.fn(async () => ({ ok: "Đã duyệt." })), returnVideo: vi.fn(), returnVideoWithNotes: vi.fn() }));

/** Chạy việc ngay, như `startTransition` nhưng đồng bộ. */
const run = vi.fn((action: () => Promise<unknown>) => void action());

beforeEach(() => {
  vi.clearAllMocks();
});

describe("buildOwnerHandlers", () => {
  it("AC-29 huỷ hộp xác nhận thì không gọi rerenderAction", () => {
    const confirm = vi.fn(() => false);
    buildOwnerHandlers({ videoId: 12, assetId: 81, thumbnailId: 22, run, confirm })[OwnerActionKind.Rerender]();

    expect(confirm).toHaveBeenCalledWith("Dựng lại video này?");
    expect(rerenderAction).not.toHaveBeenCalled();
  });

  it("AC-29 đồng ý xác nhận thì gọi rerenderAction đúng video", () => {
    buildOwnerHandlers({ videoId: 12, assetId: 81, thumbnailId: 22, run, confirm: () => true })[OwnerActionKind.Rerender]();

    expect(rerenderAction).toHaveBeenCalledWith(12);
  });

  it("AC-28 Duyệt gửi đúng bản xuất đang xem; Đăng lại gọi retryPublishAction", () => {
    const set = buildOwnerHandlers({ videoId: 12, assetId: 81, thumbnailId: 22, run, confirm: () => true });
    set[OwnerActionKind.Approve]();
    set[OwnerActionKind.Republish]();

    expect(approveVideo).toHaveBeenCalledWith({ videoId: 12, reviewedAssetId: 81, reviewedThumbnailId: 22 });
    expect(retryPublishAction).toHaveBeenCalledWith(12);
  });

  it("nút liên kết không chạy việc nào", () => {
    buildOwnerHandlers({ videoId: 12, assetId: null, thumbnailId: null, run, confirm: () => true })[OwnerActionKind.Link]();

    expect(run).not.toHaveBeenCalled();
  });
});
