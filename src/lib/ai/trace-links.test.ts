import { describe, expect, it } from "vitest";
import { FilterKey, filterHrefs, traceHref } from "./trace-links";
import { TraceRange } from "./trace-model";

const base = { range: TraceRange.Week, role: null, source: null, cause: null } as const;

describe("traceHref (AC-9: đổi một bộ lọc giữ nguyên các bộ lọc khác)", () => {
  it("mặc định không có query", () => {
    expect(traceHref(base, {})).toBe("/studio/ai/trace");
  });
  it("đổi cửa sổ, vai, nguồn, nguyên nhân", () => {
    expect(traceHref(base, { range: "24h" })).toBe("/studio/ai/trace?range=24h");
    expect(traceHref({ ...base, role: "seo" }, { fsrc: "codex" })).toBe("/studio/ai/trace?frole=seo&fsrc=codex");
    expect(traceHref(base, { cause: "het-luot" })).toBe("/studio/ai/trace?cause=het-luot");
  });
  it("chọn 'all' thì bỏ khỏi URL", () => {
    expect(traceHref({ ...base, role: "seo" }, { frole: "all" })).toBe("/studio/ai/trace");
    expect(traceHref({ ...base, range: TraceRange.Month }, { range: "7d" })).toBe("/studio/ai/trace");
  });
});

describe("filterHrefs (blocker: chọn vai/nguồn phải ra URL lọc thật, không còn mẫu {value})", () => {
  it("mỗi giá trị có URL dựng từ giá trị thật, giữ bộ lọc khác", () => {
    const hrefs = filterHrefs({ ...base, source: "codex" as never }, FilterKey.Role, ["all", "seo"]);
    expect(hrefs.seo).toBe("/studio/ai/trace?frole=seo&fsrc=codex");
    expect(hrefs.all).toBe("/studio/ai/trace?fsrc=codex");
    expect(Object.values(hrefs).join("")).not.toContain("%7B");
  });
  it("nguồn", () => {
    expect(filterHrefs(base, FilterKey.Source, ["claude"]).claude).toBe("/studio/ai/trace?fsrc=claude");
  });
});
