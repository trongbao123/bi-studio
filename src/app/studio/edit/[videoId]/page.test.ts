import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement, type ReactNode } from "react";
import { loadManualEditorVideo } from "@/lib/crew/edl-draft";
import { renderToStaticMarkup } from "react-dom/server";
import Page from "./page";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
}));
vi.mock("@/lib/crew/edl-draft", () => ({ loadManualEditorVideo: vi.fn() }));
vi.mock("@/lib/crew/ai-editing-store", () => ({ loadAssistantView: vi.fn() }));
vi.mock("@/components/workspace-back-link", () => ({ WorkspaceBackLink: () => null }));
vi.mock("@/components/crew/ai-editing-assistant", () => ({ AiEditingAssistant: () => null }));
vi.mock("@/components/crew/timeline-editor", () => ({ TimelineEditor: () => null }));
vi.mock("@/components/crew/export-review-workspace", () => ({ ExportReviewWorkspace: () => null }));
vi.mock("../film-desk.css", () => ({}));

async function open(videoId: string, search: Record<string, string | undefined> = {}) {
  const shell = Page({ params: Promise.resolve({ videoId }), searchParams: Promise.resolve(search) } as never) as ReactElement<{ children: ReactElement }>;
  const inner = shell.props.children as ReactElement<Record<string, unknown>> & { type: (props: unknown) => Promise<ReactElement> };
  return inner.type(inner.props);
}

const video = (genre: string) => ({ id: 7, title: "T", assetId: 81, assets: { "long.mp4": 81 }, genre, source: null, draft: null, status: "ready", uploadStatus: "none", youtubeVideoId: null, qc: null, leaseExpired: false, legacy: null });

beforeEach(() => vi.resetAllMocks());

describe("màn cũ /studio/edit/[videoId]", () => {
  it("AC-1 video Chuyện đời chuyển sang Xưởng phim, giữ v/asset/shot", async () => {
    vi.mocked(loadManualEditorVideo).mockResolvedValue(video("Chuyện đời") as never);
    await expect(open("7", { v: "81", asset: "81", shot: "a" })).rejects.toThrow("REDIRECT:/videos/7/edit?v=81&asset=81&shot=a");
  });

  it("AC-7 legacy=1 mở màn cũ cho Chuyện đời để xử lý nháp", async () => {
    vi.mocked(loadManualEditorVideo).mockResolvedValue(video("Chuyện đời") as never);
    await expect(open("7", { legacy: "1" })).resolves.toBeDefined();
  });

  it("AC-7 ở màn cũ (legacy=1) link mở bản hiện tại giữ legacy=1 để không bị chuyển sang Xưởng phim", async () => {
    vi.mocked(loadManualEditorVideo).mockResolvedValue(video("Chuyện đời") as never);
    const page = renderToStaticMarkup(await open("7", { legacy: "1", asset: "80" }));
    expect(page).toContain('href="/studio/edit/7?legacy=1"');
  });

  it("AC-1 video lịch sử: link mở bản hiện tại là màn cũ thường", async () => {
    vi.mocked(loadManualEditorVideo).mockResolvedValue(video("Lịch sử") as never);
    const page = renderToStaticMarkup(await open("7", { asset: "80" }));
    expect(page).toContain('href="/studio/edit/7"');
  });

  it("AC-1 video lịch sử giữ màn cũ, không redirect", async () => {
    vi.mocked(loadManualEditorVideo).mockResolvedValue(video("Lịch sử") as never);
    await expect(open("7", { asset: "81" })).resolves.toBeDefined();
  });

  it("AC-2 id rác/âm/NaN/không có -> notFound như cũ", async () => {
    for (const id of ["x", "-1", "0", "NaN", "2.5"]) await expect(open(id)).rejects.toThrow("NEXT_NOT_FOUND");
    vi.mocked(loadManualEditorVideo).mockResolvedValue(null);
    await expect(open("7")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
