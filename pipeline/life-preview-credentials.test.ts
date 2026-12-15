import { afterEach, expect, it, vi } from "vitest";
import { canRun } from "@/lib/ai";
import { loadSecrets } from "../scripts/life-trailer-preview-secrets";

afterEach(() => vi.unstubAllEnvs());

it("loại phiên Codex có refresh token trước khi router chọn fallback cho bản nghe thử", () => {
  vi.stubEnv("CODEX_TEXT_AUTH_JSON", "shared-production-session");
  loadSecrets();
  expect(process.env.CODEX_TEXT_AUTH_JSON).toBeUndefined();
  expect(canRun("codex-cli")).toBe(false);
});

it("xuất phần thân đã qua lượt đọc thành tiếng và giữ nguyên đường nối với chương gốc", async () => {
  const { revisedPreviewOpening } = await import("../scripts/life-trailer-preview-opening");
  const sourceSuffix = "Sáng hôm sau tôi ra chợ.";
  const revisedBody = "Bà gắp cho tôi miếng thịt.\n\n" + sourceSuffix;
  expect(revisedPreviewOpening({ revisedBody, sourceSuffix })).toBe("Bà gắp cho tôi miếng thịt.");
  expect(() => revisedPreviewOpening({ revisedBody, sourceSuffix: "Đường nối khác." })).toThrow();
});
