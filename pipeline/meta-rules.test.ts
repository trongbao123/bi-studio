import { describe, expect, it } from "vitest";
import { buildFixSchema } from "@/lib/seo-optimize";
import { coldOpenRule, hookTitleRule, noNameRule } from "@/lib/meta-rules";
import { metaSchema as compileSchema } from "./compile";
import { episodeSchema } from "./episode";
import { metaSchema } from "./prompts";
import { rethumbSchema } from "./rethumb";

/** Mô tả của một trường trong schema zod. */
const desc = (s: { shape: Record<string, { description?: string }> }, k: string) => s.shape[k]?.description ?? "";

describe("tiêu đề + chữ thumbnail nói ra bàn tay vàng", () => {
  it("chữ thumbnail cấm tên nhân vật ở mọi nơi sinh thumbnail", () => {
    for (const s of [episodeSchema(), metaSchema(), compileSchema(), rethumbSchema()]) expect(desc(s, "thumbnailText")).toContain(noNameRule());
  });
  it("tiêu đề theo khuôn giật tít ở mọi nơi sinh tiêu đề", () => {
    for (const s of [episodeSchema(), metaSchema(), compileSchema(), buildFixSchema()]) expect(desc(s, "title")).toContain(hookTitleRule());
  });
  it("tiêu đề Short theo khuôn giật tít", () => {
    for (const s of [episodeSchema(), metaSchema(), buildFixSchema()]) expect(desc(s, "shortTitle")).toContain(hookTitleRule());
  });
  it("mở đầu tập lấy luật mở đầu và cấm tên nhân vật ở chữ hook", () => {
    expect(desc(episodeSchema(), "coldOpen")).toContain(coldOpenRule());
    expect(desc(episodeSchema(), "hookText")).toContain(noNameRule());
  });
});
