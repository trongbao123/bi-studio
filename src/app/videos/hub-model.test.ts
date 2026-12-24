import { describe, expect, it } from "vitest";
import { HubGroup } from "./enums/HubGroup.enum";
import { HubTab } from "./enums/HubTab.enum";
import { HubWaitKind } from "./enums/HubWaitKind.enum";
import { hubCard } from "./__tests__/hub-fixture";
import { buildHubList, countTabs, describeListState, seriesFacets, toHubItems, type HubItem, type HubWait } from "./hub-model";

const CARDS = [
  hubCard({ id: 1, status: "held" }),
  hubCard({ id: 2, status: "rendering" }),
  hubCard({ id: 3, status: "queued" }),
  hubCard({ id: 4, status: "published", publishAt: "2026-12-20T12:00:00Z" }),
  hubCard({ id: 5, status: "published", publishAt: "2026-12-21T12:00:00Z" }),
  hubCard({ id: 6, status: "failed", channel: "lich-su", isAutopilot: false }),
  hubCard({ id: 7, status: "failed", channel: "main", isAutopilot: false }),
  hubCard({ id: 8, status: "ready", channel: "main", isAutopilot: false }),
  hubCard({ id: 9, status: "published", channel: "main", isAutopilot: false }),
  hubCard({ id: 10, status: "awaiting_approval", channel: "lich-su", isAutopilot: false, publishAt: "2026-12-23T01:00:00Z" }),
];

const WAITS = new Map<number, HubWait>([[3, { kind: HubWaitKind.Art, done: 1, total: 5 }]]);

const ITEMS = toHubItems({ cards: CARDS, waits: WAITS });

const listOf = ({ tab, isExpanded = false }: { tab: HubTab; isExpanded?: boolean }) => buildHubList({ items: ITEMS, tab, page: 1, isExpanded, canFold: true });

const sectionIds = (tab: HubTab) => listOf({ tab }).sections.map((section) => [section.group, section.items.map((item) => item.video.id)]);

describe("nhóm video", () => {
  it("AC-1: mặc định xếp Chờ bạn, Máy đang dựng, Đã đăng; kênh đang chạy không bị giấu", () => {
    expect(sectionIds(HubTab.Todo)).toEqual([
      [HubGroup.Waiting, [3, 1, 10]],
      [HubGroup.Running, [2]],
      [HubGroup.Published, [5, 4]],
    ]);
  });

  it("AC-5: video chờ vẽ ảnh nằm ở Chờ bạn, không nằm ở Máy đang dựng", () => {
    const waiting = ITEMS.find((item) => item.video.id === 3);

    expect(waiting?.group).toBe(HubGroup.Waiting);
    expect(waiting?.wait?.kind).toBe(HubWaitKind.Art);
  });

  it("video đã xong không còn bị coi là đang chờ trình duyệt", () => {
    const item = toHubItems({ cards: [hubCard({ id: 4, status: "published" })], waits: new Map([[4, { kind: HubWaitKind.Text, done: 0, total: 1 }]]) }).at(0);

    expect(item?.group).toBe(HubGroup.Published);
  });
});

describe("gập truyện đã dừng", () => {
  it("AC-8: tab Cần làm vẫn biết bao nhiêu video lỗi thuộc truyện đã dừng để ghi ở cuối trang", () => {
    const { totals, hidden } = listOf({ tab: HubTab.Todo });

    expect(totals[HubGroup.Failed]).toBe(2);
    expect(hidden[HubGroup.Failed]).toBe(1);
  });

  it("AC-8: bộ lọc xếp truyện nhiều video trước và đánh dấu truyện đã dừng", () => {
    const cards = [hubCard({ id: 1, seriesId: 7, seriesTitle: "Cũ", channel: "main" }), hubCard({ id: 2 }), hubCard({ id: 3 })];
    const facets = seriesFacets(toHubItems({ cards, waits: new Map() }));

    expect(facets.map(({ id, count, isStopped }) => [id, count, isStopped])).toEqual([[1, 2, false], [7, 1, true]]);
  });

  it("AC-8: số trên tab bằng dòng hiện cộng dòng gập", () => {
    const counts = countTabs(ITEMS);
    const list = listOf({ tab: HubTab.Failed });

    expect(counts[HubTab.Failed]).toBe(2);
    expect(list.order).toEqual([6]);
    expect(list.hidden[HubGroup.Failed]).toBe(1);
  });

  it("AC-8: mở gập thì đủ mọi video", () => {
    expect(listOf({ tab: HubTab.Failed, isExpanded: true }).order).toEqual([7, 6]);
    expect(listOf({ tab: HubTab.All, isExpanded: true }).order).toHaveLength(CARDS.length);
  });

  it("AC-8: mặc định vẫn đếm video chờ đăng và lỗi của truyện đã dừng", () => {
    const list = listOf({ tab: HubTab.Todo });

    expect(list.hidden[HubGroup.Ready]).toBe(1);
    expect(list.totals[HubGroup.Failed]).toBe(2);
    expect(list.totals[HubGroup.Published]).toBe(3);
  });

  it("đang tìm hoặc chọn một truyện thì không gập", () => {
    const list = buildHubList({ items: ITEMS, tab: HubTab.Failed, page: 1, isExpanded: false, canFold: false });

    expect(list.order).toEqual([7, 6]);
    expect(list.hidden[HubGroup.Failed]).toBe(0);
  });
});

describe("phân trang", () => {
  const many = toHubItems({ cards: Array.from({ length: 25 }, (_, index) => hubCard({ id: index + 1, status: "published" })), waits: new Map() });

  it("AC-9: tab có trên 20 video thì chia trang, kẹp số trang", () => {
    const second = buildHubList({ items: many, tab: HubTab.Published, page: 9, isExpanded: false, canFold: true });

    expect(second.pages).toBe(2);
    expect(second.page).toBe(2);
    expect(second.order).toHaveLength(5);
    expect(second.sections[0].count).toBe(25);
  });

  it("mặc định chỉ hiện 5 video đăng mới nhất, không phân trang", () => {
    const list = buildHubList({ items: many, tab: HubTab.Todo, page: 1, isExpanded: false, canFold: true });

    expect(list.order).toHaveLength(5);
    expect(list.pages).toBe(1);
  });
});

describe("lời báo khi danh sách trống", () => {
  const stateOf = ({ items, isNarrowed }: { items: HubItem[]; isNarrowed: boolean }) => {
    const list = buildHubList({ items, tab: HubTab.Todo, page: 1, isExpanded: false, canFold: !isNarrowed });

    return describeListState({ list, items, tab: HubTab.Todo, isNarrowed });
  };
  const ofChannel = ({ status, channel }: { status: "held" | "published" | "failed"; channel: string }) => toHubItems({ cards: [hubCard({ id: 1, status, channel })], waits: new Map() });

  it("AC-10: tìm ra video lỗi thì không báo hết việc cũng không báo tìm không thấy", () => {
    expect(stateOf({ items: ofChannel({ status: "failed", channel: "chuyen-doi" }), isNarrowed: true })).toMatchObject({ isIdle: false, isEmpty: false });
    expect(stateOf({ items: ofChannel({ status: "published", channel: "chuyen-doi" }), isNarrowed: true }).isIdle).toBe(false);
    expect(stateOf({ items: [], isNarrowed: true }).isEmpty).toBe(true);
  });

  it("AC-8: khối chỉ có video của truyện đã dừng vẫn có dòng gập, và không báo hết việc khi còn video chờ", () => {
    expect(stateOf({ items: ofChannel({ status: "held", channel: "main" }), isNarrowed: false })).toMatchObject({ isIdle: false, foldedGroups: [HubGroup.Waiting] });
    expect(stateOf({ items: ofChannel({ status: "published", channel: "main" }), isNarrowed: false }).foldedGroups).toEqual([HubGroup.Published]);
  });

  it("chỉ báo hết việc khi thật sự không còn video chờ", () => {
    expect(stateOf({ items: ofChannel({ status: "published", channel: "chuyen-doi" }), isNarrowed: false }).isIdle).toBe(true);
  });
});
