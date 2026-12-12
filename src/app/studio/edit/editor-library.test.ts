import { describe, expect, it, vi } from "vitest";
import { renderToReadableStream } from "react-dom/server";
import { createElement, type ReactNode } from "react";
import FilmEditingLibrary from "./page";

const { exportsForChannel } = vi.hoisted(() => ({ exportsForChannel: vi.fn() }));
vi.mock("@/components/workspace-back-link", () => ({ WorkspaceBackLink: ({ fallbackHref, children }: { fallbackHref: string; children: ReactNode }) => createElement("a", { href: fallbackHref }, children) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) }));
vi.mock("@/lib/channel-filter", () => ({ viewChannel: async () => "lich-su" }));
vi.mock("@/lib/crew/editor-library", () => ({ EDITOR_PAGE_SIZE: 24, exportsForChannel }));

async function openEditorLibrary(q: string) {
  const stream = await renderToReadableStream(FilmEditingLibrary({ searchParams: Promise.resolve({ q }), params: Promise.resolve({}) }));
  await stream.allReady;
  return new Response(stream).text();
}

describe("film editor entry", () => {
  it("opens the exact listed export and preserves the channel and search", async () => {
    exportsForChannel.mockResolvedValue([{ id: 42, assetId: 625, title: "Kinh thành", seriesTitle: "Lịch sử", chapterNo: 7 }]);
    const html = await openEditorLibrary("  Kinh thành  ");
    expect(exportsForChannel).toHaveBeenCalledWith({ channel: "lich-su", query: "Kinh thành", page: 1 });
    expect(html).toContain("/studio/edit/42?asset=625");
    expect(html).toContain("Kinh thành");
  });

  it("explains when no exported video matches", async () => {
    exportsForChannel.mockResolvedValue([]);
    expect(await openEditorLibrary("biển")).toContain("Chưa có bản xuất phù hợp");
  });
});

it("renders a submit control in the editor search form", async () => {
  exportsForChannel.mockResolvedValue([]);
  const html = await openEditorLibrary("");
  expect(html).toMatch(/<button[^>]*type="submit"/);
});
