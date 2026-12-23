import { describe, expect, it } from "vitest";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import type { OwnerBox } from "../video-detail";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import { isPrimaryInPane, type PrimaryAction } from "./primary-action";

const button = { kind: OwnerActionKind.Link, label: "Sửa chương và dựng lại", href: "/chapters/38#edit-held", lockedReason: null };
const box = { primary: button } as unknown as OwnerBox;
const owner: PrimaryAction = { kind: PrimaryActionKind.Owner, label: button.label, lockedReason: null, reviewKind: null, ownerButton: button };

describe("nút chính nằm ở đâu khi chưa có nguồn dựng (AC-6)", () => {
  it("AC-6 hộp Việc đang hiện cùng nút thì hộp giữ nút chính", () => {
    expect(isPrimaryInPane({ hasNoSource: true, primary: owner, box })).toBe(true);
  });

  it("AC-6 đã có nguồn dựng, hộp không có nút, hay nút thanh trên là việc khác thì thanh trên giữ", () => {
    expect(isPrimaryInPane({ hasNoSource: false, primary: owner, box })).toBe(false);
    expect(isPrimaryInPane({ hasNoSource: true, primary: owner, box: { ...box, primary: null } })).toBe(false);
    expect(isPrimaryInPane({ hasNoSource: true, primary: { ...owner, kind: PrimaryActionKind.Export }, box })).toBe(false);
  });
});
