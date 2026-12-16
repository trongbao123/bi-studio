import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { loadRadioEditor } from "@/lib/radio-editor/read";
import { readEditorDesk } from "@/lib/radio-editor/desk";
import { EditorPublishBlock } from "@/lib/radio-editor/enums/EditorPublishBlock.enum";
import Page from "./page";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
}));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: vi.fn() }));
vi.mock("@/lib/radio-editor/read", () => ({ loadRadioEditor: vi.fn() }));
vi.mock("@/lib/radio-editor/storage", () => ({ readRadioHistory: vi.fn(async () => ({ revision: 4, entries: [] })) }));
vi.mock("@/lib/radio-editor/export", () => ({ readRadioExportStatus: vi.fn(async () => null) }));
vi.mock("@/lib/radio-editor/desk", () => ({ readEditorDesk: vi.fn() }));
vi.mock("@/components/crew/export-review-workspace", () => ({ ExportReviewWorkspace: ({ assetId }: { assetId: number }) => createElement("section", null, `xem-ban-${assetId}`) }));
vi.mock("./editor", () => ({ RadioEditor: () => null }));
vi.mock("./editor.css", () => ({}));
vi.mock("@/app/studio/edit/film-desk.css", () => ({}));

const model = {
  videoId: 12, title: "Mẹ tôi", lifeScenes: true, editable: true, readOnlyReason: null, currentAssetId: 81, sourceAssetId: 81,
  hasExportChanges: false, segments: [{ index: 0, originalShot: { shotId: "a" } }, { index: 1, originalShot: { shotId: "b" } }],
};
const desk = {
  status: "awaiting_approval", uploadStatus: "none", youtubeVideoId: null, error: null, assets: { "long.mp4": 81 }, approvalPending: true, legacyDraftOps: 0,
  qcPassed: true, slimRewriting: false, elderHeld: false,
};

async function open(id: string, search: Record<string, string | string[] | undefined> = {}) {
  const shell = Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve(search) } as never) as ReactElement<{ children: ReactElement }>;
  const inner = shell.props.children as ReactElement<Record<string, unknown>> & { type: (props: unknown) => Promise<ReactElement> };
  return inner.type(inner.props);
}

const html = (element: ReactElement) => renderToStaticMarkup(element);

beforeEach(() => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  vi.mocked(loadRadioEditor).mockResolvedValue(model as never);
  vi.mocked(readEditorDesk).mockResolvedValue(desk as never);
});

describe("Xưởng phim /videos/[id]/edit", () => {
  it("AC-2 không đăng nhập hoặc id rác -> notFound, không redirect ngược về màn cũ", async () => {
    vi.mocked(isStudioAuthorized).mockResolvedValue(false);
    await expect(open("12")).rejects.toThrow("NEXT_NOT_FOUND");
    vi.mocked(isStudioAuthorized).mockResolvedValue(true);
    for (const id of ["abc", "-3", "0", "NaN", "1.5"]) await expect(open(id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("AC-2 video không phải Chuyện đời hoặc không tồn tại -> notFound", async () => {
    vi.mocked(loadRadioEditor).mockResolvedValue(null);
    await expect(open("12")).rejects.toThrow("NEXT_NOT_FOUND");
    vi.mocked(loadRadioEditor).mockResolvedValue(model as never);
    vi.mocked(readEditorDesk).mockResolvedValue(null);
    await expect(open("12")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("AC-6/AC-7 mở trình sửa kèm quyết định duyệt và banner nháp cũ", async () => {
    vi.mocked(readEditorDesk).mockResolvedValue({ ...desk, legacyDraftOps: 2 } as never);
    const element = await open("12");
    const props = element.props as { desk: { decision: { kind: string | null; block: string | null }; legacyDraft: { ops: number; href: string } | null; downloadUrl: string | null } };
    expect(props.desk.legacyDraft).toEqual({ ops: 2, href: "/studio/edit/12?legacy=1" });
    expect(props.desk.decision).toEqual({ kind: null, block: EditorPublishBlock.LegacyDraft });
    expect(props.desk.downloadUrl).toBe("/api/videos/12/long.mp4?v=81");
  });

  it("AC-6 bản chờ duyệt không còn nháp cũ -> duyệt đúng asset đang xem", async () => {
    const props = (await open("12")).props as { desk: { decision: { kind: string | null }; legacyDraft: unknown } };
    expect(props.desk.decision.kind).toBe("approve");
    expect(props.desk.legacyDraft).toBeNull();
  });

  it("AC-4 ?v= hoặc ?asset= lệch bản hiện tại -> thông báo và link mở bản hiện tại", async () => {
    for (const search of [{ v: "80" }, { asset: "80" }]) {
      const page = html(await open("12", search));
      expect(page).toContain("Bản xuất được chọn không còn là bản hiện tại");
      expect(page).toContain('href="/videos/12/edit"');
    }
  });

  it("AC-4 ?shot= hợp lệ + asset khớp -> chuyển sang đoạn tương ứng, không còn shot nên không lặp", async () => {
    await expect(open("12", { asset: "81", shot: "b" })).rejects.toThrow("REDIRECT:/videos/12/edit?seg=1");
  });

  it("AC-4 shot lạ, thiếu asset, hoặc đã có seg -> mở bình thường", async () => {
    for (const search of [{ asset: "81", shot: "zzz" }, { shot: "b" }, { asset: "81", shot: "b", seg: "0" }]) {
      const element = await open("12", search);
      expect(element.props).toHaveProperty("model");
    }
  });

  it("AC-3 Chuyện đời chưa có nguồn dựng: không 404, hiện trạng thái và bản đã xuất", async () => {
    vi.mocked(loadRadioEditor).mockResolvedValue({ ...model, segments: [], editable: false, readOnlyReason: "Thiếu EDL" } as never);
    const page = html(await open("12"));
    expect(page).toContain("Chưa có nguồn dựng");
    expect(page).toContain("xem-ban-81");
    expect(page).toContain('href="/api/videos/12/long.mp4?v=81"');
  });

  it("AC-3 chưa có cả bản xuất", async () => {
    vi.mocked(loadRadioEditor).mockResolvedValue({ ...model, segments: [], currentAssetId: null, editable: false } as never);
    vi.mocked(readEditorDesk).mockResolvedValue({ ...desk, assets: {} } as never);
    const page = html(await open("12"));
    expect(page).toContain("Chưa có nguồn dựng");
    expect(page).not.toContain("long.mp4");
  });
});
