import { describe, expect, it } from "vitest";
import { z } from "zod";
import { reviseScriptSchema } from "@/lib/story/editor";
import { toProviderJsonSchema } from "./json-schema";

const SAFE_INT_BOUND = "9007199254740991";

describe("DOCTOR-PER-ACT A: schema gửi provider", () => {
  it("paragraphs [{para:int, text}] không còn ±9007199254740991 nhưng vẫn là integer", () => {
    const text = JSON.stringify(toProviderJsonSchema(reviseScriptSchema));
    expect(text).not.toContain(SAFE_INT_BOUND);
    expect(text).toContain('"type":"integer"');
  });

  it("giữ nguyên cận người viết schema đặt (min 1 / max 5) và nhánh lồng nhau", () => {
    const schema = z.object({ act: z.number().int().min(1).max(5), list: z.array(z.object({ n: z.number().int() })) });
    const out = toProviderJsonSchema(schema) as { properties: { act: Record<string, unknown>; list: { items: { properties: { n: Record<string, unknown> } } } } };
    expect(out.properties.act).toMatchObject({ type: "integer", minimum: 1, maximum: 5 });
    expect(out.properties.list.items.properties.n.minimum).toBeUndefined();
    expect(out.properties.list.items.properties.n.maximum).toBeUndefined();
  });

  it("nonnegative vẫn giữ minimum 0, chỉ bỏ cận trên safe-int tự sinh", () => {
    const out = toProviderJsonSchema(z.object({ n: z.number().int().nonnegative() })) as { properties: { n: Record<string, unknown> } };
    expect(out.properties.n.minimum).toBe(0);
    expect(out.properties.n.maximum).toBeUndefined();
  });
});
