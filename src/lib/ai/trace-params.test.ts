import { describe, expect, it } from "vitest";
import { AiErrorCause } from "./call-log";
import { AiSourceId, TraceRange } from "./trace-model";
import { parseTraceParams } from "./trace-params";

describe("parseTraceParams (AC-9, AC-10: tham số URL qua danh sách cho phép)", () => {
  it("mặc định: 7 ngày, tất cả vai/nguồn/nguyên nhân", () => {
    expect(parseTraceParams({})).toEqual({ range: TraceRange.Week, role: null, source: null, cause: null });
  });
  it("giá trị hợp lệ được giữ", () => {
    expect(parseTraceParams({ range: "24h", frole: "seo", fsrc: "codex", cause: "het-luot" })).toEqual({ range: TraceRange.Day, role: "seo", source: AiSourceId.Codex, cause: AiErrorCause.Quota });
  });
  it("giá trị lạ hoặc mảng về mặc định", () => {
    expect(parseTraceParams({ range: "99d", frole: "hacker", fsrc: ["codex"], cause: "<script>" })).toEqual({ range: TraceRange.Week, role: null, source: null, cause: null });
  });
});
