import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import CrewRosterPage from "./page";

vi.mock("./crew-workflow", () => ({ CrewWorkflow: () => "GRAPH_LOADED" }));
vi.mock("@/components/crew/workforce", () => ({ Workforce: () => null }));
vi.mock("@/components/crew/workforce-inspector", () => ({ WorkforceInspector: () => null }));
vi.mock("@/lib/crew/workforce-query", () => ({}));
vi.mock("@/lib/crew/overrides", () => ({}));

it("shows a recoverable error instead of querying the graph for an oversized render ID", async () => {
  const searchParams = Promise.resolve({ video: "2147483648" });
  const page = CrewRosterPage({ params: Promise.resolve({}), searchParams });
  const content = page.props.children;
  const markup = renderToStaticMarkup(await content.type(content.props));
  expect(markup).toContain("Mã bản dựng không hợp lệ");
  expect(markup).not.toContain("GRAPH_LOADED");
});
