import { renderToReadableStream } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { WorkforceInspector } from "./workforce-inspector";

vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: () => true }));
vi.mock("@/lib/crew/queries", () => ({}));
vi.mock("@/lib/crew/overrides", () => ({}));
vi.mock("@/lib/studio-command", () => ({}));
vi.mock("./workforce-console", () => ({}));
vi.mock("./role-ai-editor", () => ({}));
vi.mock("./workforce-drawer", () => ({ WorkforceDrawer: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lib/crew/workforce-inspector", () => ({
  readWorkforceRun: () => ({ id: 62, output: null, summary: "Bản dựng đã kiểm tra." }),
}));

it("shows an attempt's saved summary when no structured output was recorded", async () => {
  const inspector = await WorkforceInspector({ roleId: "director", tab: "io", runId: "62" });
  const html = await new Response(await renderToReadableStream(inspector)).text();
  expect(html).toContain("Bản dựng đã kiểm tra.");
  expect(html).not.toContain("Chưa có đầu ra đã lưu cho lượt này.");
});
