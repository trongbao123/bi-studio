import { describe, expect, it } from "vitest";
import { isInsufficientScopeError } from "./youtube";

describe("isInsufficientScopeError", () => {
  it("reason insufficientPermissions (Analytics/Reporting API) → true", () => {
    expect(isInsufficientScopeError({ error: { code: 403, errors: [{ reason: "insufficientPermissions" }] } })).toBe(true);
  });
  it("status ACCESS_TOKEN_SCOPE_INSUFFICIENT → true", () => {
    expect(isInsufficientScopeError({ error: { code: 403, status: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" } })).toBe(true);
  });
  it("lỗi 403 khác (vd thật sự không có quyền quản lý kênh) → false, không khớp theo message", () => {
    expect(isInsufficientScopeError({ error: { code: 403, errors: [{ reason: "forbidden" }], message: "The permissions are insufficient for this operation." } })).toBe(false);
  });
  it("lỗi 500/không có error → false", () => {
    expect(isInsufficientScopeError({ error: { code: 500, message: "boom" } })).toBe(false);
    expect(isInsufficientScopeError({})).toBe(false);
    expect(isInsufficientScopeError(null)).toBe(false);
  });
});
