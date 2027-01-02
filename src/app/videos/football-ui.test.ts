import { createElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reviews = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/studio", () => ({ videoPanel: vi.fn() }));
vi.mock("@/lib/home-queries", () => ({ reviewScores: vi.fn(async () => new Map()) }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: vi.fn(async () => ({ pass: 90 })) }));
vi.mock("@/../pipeline/football-review", () => ({ readFootballReviews: reviews.read }));
vi.mock("@/app/actions", () => ({ rerenderAction: vi.fn(), retryPublishAction: vi.fn() }));
vi.mock("@/app/studio/actions", () => ({ approveVideo: vi.fn(), returnVideo: vi.fn(), returnVideoWithNotes: vi.fn() }));
vi.mock("@/app/videos/[id]/tool-actions", () => ({ runVideoToolAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/components/owner-feedback", () => ({ OwnerFeedback: () => null }));
vi.mock("./panel-sheet", () => ({ QcJumpButton: () => null }));
vi.mock("./panel-shorts", () => ({ PanelShorts: () => null }));

import { wizardChannels } from "@/app/series/new/wizard-state";
import { ApprovalRow } from "@/components/crew/approval-row";
import { DesktopTools } from "@/components/flow/desktop-tools";
import { VideoOverviewBottom } from "@/components/flow/video-overview";
import { FootballDiscardConfirm } from "@/components/football-discard";
import { OwnerFeedback } from "@/components/owner-feedback";
import { describeFootballDeadline, isBulkAllowed, withoutSharedWriting } from "@/lib/football/edition-review";
import { ChapterPrimaryKind } from "@/lib/story/enums/ChapterPrimaryKind.enum";
import { videoPanel } from "@/lib/studio";
import { describeStoryFlow } from "@/lib/story-flow/flow";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { OwnerBoxView } from "./[id]/owner-box";
import { describeOwnerBox, type OwnerBoxInput } from "./[id]/video-detail";
import { PanelActions } from "./hub-client";
import { VideoPanel } from "./video-panel";

const NOW = new Date("2026-12-23T01:00:00.000Z");
const PUBLISH_BY = new Date("2026-12-23T09:00:00.000Z");
const OPEN = { publishBy: PUBLISH_BY, expired: false, warnings: ["Tin s5 không được đọc."], nowMs: NOW.getTime() };
const EXPIRED = { ...OPEN, expired: true, nowMs: PUBLISH_BY.getTime() };

const flowData = ({ football }: { football: boolean }) => ({
  video: { id: 7, status: "held", uploadStatus: "none", youtubeVideoId: null, meta: null, files: { "long.mp4": "u" } },
  series: { id: 3, title: "BĐ", genre: football ? "Bóng đá" : "Tiên hiệp", narratorKind: null, life: false },
  youtube: { channelKey: football ? "bong-da" : "main" },
}) as unknown as ComponentProps<typeof DesktopTools>["data"];
const scores = { qc: null, doctor: null, qcPass: 90, doctorVerdict: null };

describe("A1 nút server từ chối không hiện cho bóng đá", () => {
  it.each([["menu Công cụ", DesktopTools], ["khối Công cụ trên điện thoại", VideoOverviewBottom]])("%s: không có Dựng lại", (_name, Component) => {
    const render = (football: boolean) => renderToStaticMarkup(createElement(Component as typeof DesktopTools, { data: flowData({ football }), scores, rerenderButtonShown: false }));

    expect(render(false)).toContain("Dựng lại");
    expect(render(true)).not.toContain("Dựng lại");
    expect(render(true)).toContain("Chấm QC lại");
  });

  it("trang tạo truyện không cho chọn bong-da, kể cả khi đang lọc kênh đó", () => {
    const options = [{ key: "chuyen-doi", name: "CĐ", youtubeId: null }, { key: "bong-da", name: "BĐ", youtubeId: null }];

    expect(wizardChannels({ options, current: "bong-da", fallback: "chuyen-doi" })).toEqual({ channels: [{ value: "chuyen-doi", label: "CĐ" }], initialChannel: "chuyen-doi" });
  });

  it("chương bóng đá không có nút viết, chương kênh khác giữ nguyên", () => {
    const write = { kind: ChapterPrimaryKind.Write, label: "Viết", disabled: false, reason: null, href: null };

    expect(withoutSharedWriting({ action: write, football: true }).kind).toBe(ChapterPrimaryKind.None);
    expect(withoutSharedWriting({ action: write, football: false })).toBe(write);
  });

  it("thao tác hàng loạt ẩn khi trong số đã chọn có video server từ chối", () => {
    expect(isBulkAllowed({ selected: [1, 2], blocked: [2] })).toBe(false);
    expect(isBulkAllowed({ selected: [1, 3], blocked: [2] })).toBe(true);
  });
});

const panelOf = ({ football }: { football: boolean }) => ({
  card: {
    id: 9, status: "awaiting_approval", uploadStatus: "none", youtubeVideoId: null, error: null, chapterNo: 1, chapterTitle: "t", compilation: null, shortClip: null,
    seriesTitle: "s", channel: football ? "bong-da" : "chuyen-doi", durationSec: 480, publishAt: null, pct: null, ytPrivacy: null, live: null, ytThumb: null, hasThumb: false,
  },
  genre: football ? "Bóng đá" : "chuyện đời", life: false, slimRewriting: false, longAssetId: 5, qcScore: null, qcEngine: null, qcAiUnavailable: null,
  cpuBudgetExhausted: false, qcIssues: [], uploadError: null, updatedAt: NOW, shorts: null, chapterId: 3, editableChapter: false, scriptIssues: [],
  elderOpeningWarning: null, metadataIssues: null,
});

const elements = (node: ReactNode): ReactElement<Record<string, unknown>>[] => {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<Record<string, unknown>>;

  return [element, ...elements(element.props.children as ReactNode)];
};

const renderPanel = async ({ football, review }: { football: boolean; review?: typeof OPEN }) => {
  vi.mocked(videoPanel).mockResolvedValue(panelOf({ football }) as unknown as Awaited<ReturnType<typeof videoPanel>>);
  reviews.read.mockResolvedValue(new Map(review ? [[9, review]] : []));
  const tree = elements(await VideoPanel({ id: 9 }));
  const actions = tree.find((element) => element.type === PanelActions);

  return { tree, actions: actions?.props ?? {} };
};

describe("panel video bóng đá", () => {
  beforeEach(() => vi.clearAllMocks());

  it("A1 không Render lại, không ô góp ý viết lại; A2 dùng Bỏ bản tin", async () => {
    const { tree, actions } = await renderPanel({ football: true, review: OPEN });

    expect(actions).toMatchObject({ canRerender: false, canApprove: true, discards: true });
    expect(tree.some((element) => element.type === OwnerFeedback)).toBe(false);
  });

  it("A3 quá hạn: không duyệt, không đăng lại", async () => {
    const { actions } = await renderPanel({ football: true, review: EXPIRED });

    expect(actions).toMatchObject({ canApprove: false, canRepublish: false, discards: true });
  });

  it("kênh khác giữ nguyên", async () => {
    const { tree, actions } = await renderPanel({ football: false });

    expect(actions).toMatchObject({ canRerender: true, canApprove: true, discards: false });
    expect(tree.some((element) => element.type === OwnerFeedback)).toBe(true);
    expect(reviews.read).not.toHaveBeenCalled();
  });
});

const boxFacts = (patch: Partial<OwnerBoxInput> = {}): OwnerBoxInput => {
  const video = { id: 9, status: "awaiting_approval" as const, uploadStatus: "none" as const, error: null, uploadError: null, youtubeVideoId: null, publishAt: null, hasExport: true };
  const flow = describeStoryFlow({ chapterId: 3, chapterStatus: "approved", hasContent: true, video, isWebWriting: false, now: NOW });

  return {
    flow, phase: VideoPhase.Review, videoId: 9, chapterId: 3, hasExport: true, canApprove: true, canRerender: false, canRepublish: false, isLoginExpired: false,
    qcRows: [], editChapterHref: null, now: NOW, ...patch,
  };
};

describe("hộp Việc của bản tin", () => {
  it("A1 không có nút dựng lại dù đang khoá", () => {
    const box = describeOwnerBox(boxFacts({ football: OPEN }));

    expect(box).toMatchObject({ secondary: null, discards: true, canReturn: true });
    expect(box.primary).not.toBeNull();
    expect(describeOwnerBox(boxFacts()).secondary).not.toBeNull();
  });

  it("A3 quá hạn: không còn nút duyệt, nói rõ quá hạn, vẫn bỏ được", () => {
    const box = describeOwnerBox(boxFacts({ football: EXPIRED, canApprove: false }));

    expect(box).toMatchObject({ primary: null, secondary: null, canReturn: true });
    expect(box.body).toContain("quá hạn đăng");
  });

  it("A2 hộp hiện Bỏ bản tin này thay cho Trả về kèm ghi chú", () => {
    const html = renderToStaticMarkup(createElement(OwnerBoxView, { box: describeOwnerBox(boxFacts({ football: OPEN })), videoId: 9, assetId: 5 }));

    expect(html).toContain("Bỏ bản tin này");
    expect(html).not.toContain("Trả về");
  });
});

describe("A2 Bỏ bản tin này", () => {
  it("panel danh sách: đổi chữ, kênh khác giữ Trả về", () => {
    const render = (discards: boolean) => renderToStaticMarkup(createElement(PanelActions, { videoId: 9, assetId: 5, canApprove: true, canRerender: false, canRepublish: false, discards }));

    expect(render(true)).toContain("Bỏ bản tin này");
    expect(render(true)).not.toContain("Trả về");
    expect(render(false)).toContain("Trả về");
  });

  it("AC-7: bản tin quá hạn thì Bỏ bản tin là nút chính", () => {
    const render = (canApprove: boolean) => renderToStaticMarkup(createElement(PanelActions, { videoId: 9, assetId: 5, canApprove, canRerender: false, canRepublish: false, discards: true }));

    expect(render(false)).toContain("btn-primary");
    expect(render(true).match(/btn-primary/gu)).toHaveLength(1);
  });

  it("hàng duyệt: đổi chữ cho bong-da", () => {
    const video = { id: 9, assetId: 5, thumbnailId: 6, title: "t", channel: "bong-da", error: "", score: null };
    const html = renderToStaticMarkup(createElement(ApprovalRow, { video }));

    expect(html).toContain("Bỏ bản tin này");
    expect(html).not.toContain("Trả về");
  });

  it("bước xác nhận nói rõ hậu quả", () => {
    const html = renderToStaticMarkup(createElement(FootballDiscardConfirm, { pending: false, onConfirm: () => undefined, onCancel: () => undefined }));

    expect(html).toContain("không dựng lại");
    expect(html).toContain("dùng ở bản sau");
    expect(html).toContain("Xác nhận bỏ");
  });
});

describe("A3 hạn đăng", () => {
  it("ghi giờ hạn và còn bao lâu; quá hạn thì nói quá hạn", () => {
    const later = { ...OPEN, nowMs: PUBLISH_BY.getTime() - 200 * 60_000 };

    expect(describeFootballDeadline(later)).toBe("Hạn đăng 16:00 23/12 · còn 3 giờ 20 phút");
    expect(describeFootballDeadline({ ...OPEN, nowMs: PUBLISH_BY.getTime() - 59_000 })).toBe("Hạn đăng 16:00 23/12 · còn dưới 1 phút");
    expect(describeFootballDeadline(EXPIRED)).toBe("Hạn đăng 16:00 23/12 · đã quá hạn");
    expect(describeFootballDeadline({ ...EXPIRED, publishBy: null })).toBe("Đã quá hạn đăng");
  });
});
