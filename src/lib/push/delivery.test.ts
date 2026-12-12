import { describe, expect, it } from "vitest";
import { goneEndpoints, type PushAttempt } from "./delivery";

const attempt = (endpoint: string, statusCode?: number): PushAttempt => ({ endpoint, statusCode });

describe("goneEndpoints", () => {
  it("chỉ 404 và 410 mới bị xoá — subscription đã huỷ/hết hạn", () => {
    const gone = goneEndpoints([attempt("a", 410), attempt("b", 404), attempt("c", 500), attempt("d", 429), attempt("e")]);
    expect(gone).toEqual(["a", "b"]);
  });

  it("lần gửi thành công (không có lỗi) không bị xoá", () => {
    expect(goneEndpoints([attempt("a")])).toEqual([]);
  });
});
