import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ROSTER } from "@/lib/crew/roster";
import { StaffDirectory } from "./staff-directory";

vi.mock("./actions", () => ({ setWorkflowRole: vi.fn() }));

describe("staff configuration directory", () => {
  it("links each role once to its configuration and toggles only optional roles", () => {
    const html = renderToStaticMarkup(createElement(StaffDirectory, { overrides: {}, jobOverrides: {}, search: "" }));
    for (const role of ROSTER) {
      expect(html.split(`role=${role.id}&amp;tab=configuration`)).toHaveLength(2);
    }
    expect(html.match(/name="enabled"/g)).toHaveLength(ROSTER.filter((role) => role.optional).length);
  });

  it("filters the directory by the configured model", () => {
    const html = renderToStaticMarkup(createElement(StaffDirectory, { search: "fixture-unique", overrides: {}, jobOverrides: { writer: [{ provider: "codex-cli", model: "fixture-unique" }] } }));
    expect(html).toContain("role=writer");
    expect(html).not.toContain("role=director");
  });
});
