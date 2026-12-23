import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import type { SeriesCard } from "@/lib/studio";
import { NEW_SERIES_HREF } from "./constants/stories.constant";
import { ShelfCard } from "./shelf-card";
import { ShelfGrid } from "./shelf-grid";
import { ShelfPosterImage } from "./shelf-poster-image";
import { PRIMARY_BUTTON_CLASS } from "./story-style";

vi.mock("next/link", () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => createElement("a", { href, className }, children) }));
vi.mock("@/app/series/pause-actions", () => ({ setSeriesAutoPausedAction: vi.fn() }));

/** Thư mục trang Truyện. */
const STORIES_DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/u, "$1"));

/** Các mã màu tím của bản cũ. */
const OLD_PURPLE = /7c5cff|124, ?92, ?255|8b6cff|6a45f5|7a58f7|148, ?163, ?255/i;

/** Bộ truyện mẫu. */
const CARD = { id: 5, title: "Chuyện Đời Lắng Đọng", channel: "chuyen-doi", genre: "Chuyện đời", total: 31, autopilot: true, chaptersPerDay: 1 } as unknown as SeriesCard;

/**
 * Chương mẫu của bộ.
 * @param id - mã chương
 * @param stage - bước đang dừng
 * @param urgency - nhóm gấp
 * @returns hàng bảng
 */
function rowOf(id: number, stage: StoryStage, urgency: Urgency): StoryRow {
  const flow = { stage, state: StageState.Waiting, stateLabel: "", reason: "Kịch bản bị giữ", action: { label: "Sửa chương và dựng lại", href: "/chapters/1" }, urgency, isOverdue: false, doneStages: [], waitingForWebArt: false, publishAt: null };

  return { chapterId: id, chapterNo: id, title: "T", seriesId: 5, seriesTitle: "B", channel: "chuyen-doi", channelLabel: "K", words: 0, videoId: null, durationSec: null, cover: null, flow, updatedAt: new Date(0) } as unknown as StoryRow;
}

const ROWS = [rowOf(38, StoryStage.Render, Urgency.Urgent), rowOf(1, StoryStage.Publish, Urgency.Done), rowOf(2, StoryStage.Publish, Urgency.Done)];

describe("thẻ bộ truyện trên kệ (AC-7)", () => {
  it("AC-7: có poster, ba số liệu thẳng cột và chú giải chữ cho thanh tỷ lệ chương", () => {
    const html = renderToStaticMarkup(createElement(ShelfCard, { card: CARD, rows: ROWS, insight: { views: 2837 } as never }));

    expect(html).toContain("st-poster");
    expect((html.match(/class="st-fact"/g) ?? []).length).toBe(3);
    expect(html).toMatch(/Lượt xem 28 ngày/);
    expect(html).toMatch(/Đã đăng\s*(?:<[^>]+>\s*)*2\b/);
  });

  it("AC-7: hàng 'Việc kế tiếp' kèm đúng một nút chính", () => {
    const html = renderToStaticMarkup(createElement(ShelfCard, { card: CARD, rows: ROWS, insight: null }));

    expect(html).toContain("Việc kế tiếp");
    expect(html.split(PRIMARY_BUTTON_CLASS).length - 1).toBe(1);
  });

  it("AC-7: giữ công tắc Tự viết 1 chương mỗi ngày và nút tạm dừng", () => {
    const html = renderToStaticMarkup(createElement(ShelfCard, { card: CARD, rows: ROWS, insight: null }));

    expect(html).toContain("Tự viết 1 chương mỗi ngày");
    expect(html).not.toContain("st-tr");
    expect(html).not.toContain('role="switch"');
    expect(html).toContain("Tạm dừng kênh");
  });
});

describe("kệ truyện (AC-7)", () => {
  it("AC-7: lưới có thêm ô 'Thêm một bộ truyện' dẫn tới /series/new", () => {
    const html = renderToStaticMarkup(createElement(ShelfGrid, { cards: [CARD], rowsBySeries: new Map([[5, ROWS]]), insights: new Map() }));

    expect(html).toContain("st-shelf");
    expect(html).toContain("Thêm một bộ truyện");
    expect(html).toContain(`href="${NEW_SERIES_HREF}"`);
  });

  it("AC-7: chưa có bộ nào thì chỉ hiện trạng thái rỗng với một nút tạo truyện", () => {
    const html = renderToStaticMarkup(createElement(ShelfGrid, { cards: [], rowsBySeries: new Map(), insights: new Map() }));

    expect(html).toContain("Chưa có bộ truyện nào");
    expect(html).not.toContain("Thêm một bộ truyện");
  });
});

describe("bản sắc B của trang Truyện (AC-7, AC-8)", () => {
  it("AC-7: không còn mã màu tím cũ trong nguồn của trang Truyện", () => {
    const files = readdirSync(STORIES_DIR).filter((name) => /\.(ts|tsx|css)$/.test(name) && !name.endsWith(".test.ts"));
    const offenders = files.filter((name) => OLD_PURPLE.test(readFileSync(path.join(STORIES_DIR, name), "utf8")));

    expect(offenders).toEqual([]);
  });

  it("AC-7: lưới giãn theo màn (cột tối thiểu 520px: 2 cột ở 1440, 3 cột ở 2000 sau khi trừ menu trái) trong khung tối đa 1920px", () => {
    const css = readFileSync(path.join(STORIES_DIR, "stories.css"), "utf8");

    expect(css).toMatch(/\.st-shelf\s*\{[^}]*repeat\(auto-fill,\s*minmax\(min\(100%,\s*520px\),\s*1fr\)\)/);
    expect(css).toMatch(/\.stories-b\s*\{[^}]*max-width:\s*1920px/);
  });

  it("AC-8: chữ trong CSS trang Truyện không nhỏ hơn 13,5px", () => {
    const css = readFileSync(path.join(STORIES_DIR, "stories.css"), "utf8");
    const sizes = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((match) => Number(match[1]));

    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.filter((size) => size < 13.5)).toEqual([]);
  });

  it("AC-7: màu tỷ lệ chương là token --st-* của bản sắc B khai ở ui-tokens.css, không rơi về màu cũ", () => {
    const tokens = readFileSync(path.join(STORIES_DIR, "..", "ui-tokens.css"), "utf8");
    const constants = readFileSync(path.join(STORIES_DIR, "constants", "stories.constant.ts"), "utf8");

    expect(tokens).toMatch(/--st-published:/);
    expect(tokens).toMatch(/--st-writing:/);
    expect(constants).not.toMatch(/var\(--(ok|run|warn|accent|dim),/);
  });
});

describe("kệ truyện: căn hàng, khoảng cách, cỡ chữ (AC-7, AC-8)", () => {
  const css = readFileSync(path.join(STORIES_DIR, "stories.css"), "utf8");

  it("AC-7: nhãn số liệu nằm một dòng để ba số thẳng hàng", () => {
    expect(css).toMatch(/\.st-fact \.st-k\s*\{[^}]*white-space:\s*nowrap/);
  });

  it("AC-7: lưới không đè margin dưới, cách nút bên dưới một nấc 24px", () => {
    const rule = css.match(/\n\.st-shelf\s*\{([^}]*)\}/)?.[1] ?? "";

    expect(rule).not.toMatch(/(?:^|;)\s*margin:\s*0/);
    expect(rule).toMatch(/margin-block:\s*0 var\(--ui-s5\)/);
  });

  it("AC-8: chữ tab, chip lọc và nút kiểu xem không dưới 15px", () => {
    const small = readdirSync(STORIES_DIR).filter((name) => name.endsWith(".tsx") && readFileSync(path.join(STORIES_DIR, name), "utf8").includes("text-[14px]"));

    expect(small).toEqual([]);
  });

  it("AC-7: ảnh bìa tải lỗi thì rơi về bìa chữ", () => {
    let hasFailed = false;
    const Probe = () => {
      const element = ShelfPosterImage({ src: "/api/videos/1/thumb.jpg", text: "Chuyện Đời" });
      if (!hasFailed && element.type === "img") {
        hasFailed = true;
        (element.props as { onError: () => void }).onError();
      }

      return element;
    };
    const html = renderToStaticMarkup(createElement(Probe));

    expect(html).not.toContain("<img");
    expect(html).toContain("Chuyện Đời");
  });
});
