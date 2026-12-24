import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/studio", () => ({ videoPanel: vi.fn() }));
vi.mock("@/lib/home-queries", () => ({ reviewScores: vi.fn(async () => new Map()) }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: vi.fn(async () => ({ pass: 90 })) }));
vi.mock("./hub-client", () => ({ PanelActions: () => null, PanelTools: () => null }));
vi.mock("./panel-sheet", () => ({ QcJumpButton: () => null }));
vi.mock("./load-hub", () => ({ loadHubWaits: vi.fn(() => Promise.resolve(new Map())) }));
vi.mock("./panel-shorts", () => ({ PanelShorts: () => null }));
vi.mock("@/components/flow/rewrite-hold-notice", () => ({ RewriteHoldNotice: () => null }));

import { videoPanel } from "@/lib/studio";
import { HubWaitKind } from "./enums/HubWaitKind.enum";
import { loadHubWaits } from "./load-hub";
import { VideoPanel } from "./video-panel";

/** Video đang giữ lại chờ chủ kênh duyệt — đúng trạng thái panel bị vẽ lặp cụm nút trên production (#10014). */
const HELD_VIDEO_CARD = {
  id: 10014,
  status: "held",
  uploadStatus: "none",
  youtubeVideoId: null,
  error: null,
  chapterNo: 34,
  chapterTitle: "Chị dâu",
  compilation: null,
  shortClip: null,
  seriesTitle: "Chuyện Đời Lắng Đọng",
  channel: "chuyen-doi",
  durationSec: 4076,
  publishAt: null,
  pct: null,
  ytPrivacy: null,
  live: null,
  ytThumb: null,
  hasThumb: false,
};

/** Dữ liệu panel tối thiểu cho video giữ lại có bản xuất. */
const HELD_PANEL = {
  card: HELD_VIDEO_CARD,
  life: true,
  slimRewriting: false,
  longAssetId: 1,
  qcScore: null,
  qcEngine: "cpu",
  qcAiUnavailable: true,
  cpuBudgetExhausted: false,
  qcIssues: [],
  uploadError: null,
  updatedAt: "2026-12-12T04:17:00Z",
  shorts: [],
};

/** Phần tử có class chứa `marker` đầu tiên trong cây (duyệt sâu). */
function findByClass(node: ReactNode, marker: string): ReactElement<{ className?: string; children?: ReactNode }> | null {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(node)) return null;
  if (typeof node.props.className === "string" && node.props.className.includes(marker)) return node;
  const children = Array.isArray(node.props.children) ? node.props.children : [node.props.children];
  for (const child of children) {
    const found = findByClass(child, marker);
    if (found) return found;
  }

  return null;
}

describe("VideoPanel", () => {
  it("các phần tử anh em trong thân panel không trùng key (key trùng làm router.refresh nhân bản cụm nút Duyệt/Trả về)", async () => {
    vi.mocked(videoPanel).mockResolvedValue(HELD_PANEL as never);
    const panel = await VideoPanel({ id: HELD_VIDEO_CARD.id });
    const body = findByClass(panel, "space-y-4");
    const siblings = (Array.isArray(body?.props.children) ? body.props.children : []).flat();
    const keys = siblings.filter(isValidElement).map((child) => child.key).filter((key) => key !== null);

    expect(keys.length).toBeGreaterThan(1);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

it.each(["held", "awaiting_approval"])("hiển thị nhận xét mở đầu khi duyệt video %s", async status => {
  const elderOpeningWarning = "Câu giới thiệu còn ghép hai ý.";
  vi.mocked(videoPanel).mockResolvedValue({ ...HELD_PANEL, card: { ...HELD_VIDEO_CARD, status }, elderOpeningWarning } as never);
  const panel = await VideoPanel({ id: HELD_VIDEO_CARD.id });
  expect(containsText(panel, elderOpeningWarning)).toBe(true);
});

/** Read visible text children without serializing React component internals. */
function containsText(node: ReactNode, text: string): boolean {
  if (typeof node === "string") return node.includes(text);
  if (Array.isArray(node)) return node.some(child => containsText(child, text));
  return isValidElement<{ children?: ReactNode }>(node) && containsText(node.props.children, text);
}

it("AC-1 cho sửa chương bị giữ ngay khi chưa có bản xuất", async () => {
  vi.mocked(videoPanel).mockResolvedValue({ ...HELD_PANEL, chapterId: 10129, longAssetId: null, editableChapter: true } as never);
  const panel = await VideoPanel({ id: HELD_VIDEO_CARD.id });
  expect(containsText(panel, "Sửa chương")).toBe(true);
  expect(findByClass(panel, "aspect-video")).toBeNull();
});

it("AC-5 video chờ vẽ ảnh nói rõ cần mở trình duyệt, không nói máy đang dựng", async () => {
  vi.mocked(loadHubWaits).mockResolvedValueOnce(new Map([[HELD_VIDEO_CARD.id, { kind: HubWaitKind.Art, done: 3, total: 4 }]]));
  vi.mocked(videoPanel).mockResolvedValue({ ...HELD_PANEL, longAssetId: null, card: { ...HELD_VIDEO_CARD, status: "queued" } } as never);
  const panel = await VideoPanel({ id: HELD_VIDEO_CARD.id });

  expect(containsText(panel, "Chờ vẽ ảnh")).toBe(true);
  expect(containsText(panel, "Máy không tự đăng")).toBe(false);
});
