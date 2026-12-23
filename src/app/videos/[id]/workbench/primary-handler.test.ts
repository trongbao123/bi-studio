import { describe, expect, it, vi } from "vitest";
import { EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import type { PrimaryAction } from "./primary-action";
import { resolvePrimaryHandler, type PrimaryHandlers } from "./primary-handler";

/** Bộ xử lý giả ghi nhận từng lần gọi. */
function handlers(): PrimaryHandlers {
  return {
    exportVideo: vi.fn(),
    review: vi.fn(),
    owner: { [OwnerActionKind.Approve]: vi.fn(), [OwnerActionKind.Rerender]: vi.fn(), [OwnerActionKind.Republish]: vi.fn(), [OwnerActionKind.CliText]: vi.fn(), [OwnerActionKind.Link]: vi.fn() },
  };
}

/** Nút chính tối thiểu. */
function action(overrides: Partial<PrimaryAction>): PrimaryAction {
  return { kind: PrimaryActionKind.None, label: "", lockedReason: null, reviewKind: null, ownerButton: null, ...overrides };
}

describe("resolvePrimaryHandler", () => {
  it("AC-25 Export gọi đúng việc xuất", () => {
    const set = handlers();
    resolvePrimaryHandler(action({ kind: PrimaryActionKind.Export }), set)?.();

    expect(set.exportVideo).toHaveBeenCalledTimes(1);
  });

  it("AC-28 Review gọi reviewRadioExport với đúng việc được phép", () => {
    const set = handlers();
    resolvePrimaryHandler(action({ kind: PrimaryActionKind.Review, reviewKind: EditorPublishKind.Publish }), set)?.();

    expect(set.review).toHaveBeenCalledWith(EditorPublishKind.Publish);
  });

  it("AC-29 Owner gọi đúng việc theo loại nút của hộp Việc", () => {
    const set = handlers();
    const ownerButton = { kind: OwnerActionKind.Rerender, label: "Dựng lại", href: null, lockedReason: null };
    resolvePrimaryHandler(action({ kind: PrimaryActionKind.Owner, ownerButton }), set)?.();

    expect(set.owner[OwnerActionKind.Rerender]).toHaveBeenCalledTimes(1);
    expect(set.owner[OwnerActionKind.Approve]).not.toHaveBeenCalled();
  });

  it("nút khoá, nút không việc, nút liên kết hoặc Review chưa có việc -> không có xử lý", () => {
    const set = handlers();
    const link = { kind: OwnerActionKind.Link, label: "Mở YouTube", href: "https://youtu.be/x", lockedReason: null };

    expect(resolvePrimaryHandler(action({ kind: PrimaryActionKind.Export, lockedReason: "Bận" }), set)).toBeNull();
    expect(resolvePrimaryHandler(action({}), set)).toBeNull();
    expect(resolvePrimaryHandler(action({ kind: PrimaryActionKind.Owner, ownerButton: link }), set)).toBeNull();
    expect(resolvePrimaryHandler(action({ kind: PrimaryActionKind.Review, reviewKind: null }), set)).toBeNull();
  });
});
