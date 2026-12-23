/** Đọc dữ liệu trang Video: số truy vấn cố định, không phụ thuộc số video. */
import { viewChannel } from "@/lib/channel-filter";
import { type HubCard, videoHubCards, type VideoKind } from "@/lib/studio";
import { webArtProgressForDisplay } from "@/lib/web-artist/queue";
import { webTextProgress } from "@/lib/web-text/records";
import { RenderStatus } from "./[id]/timeline/enums/RenderStatus.enum";
import { HUB_ROW_LIMIT } from "./constants/video-hub.constant";
import { HubKind } from "./enums/HubKind.enum";
import { HubWaitKind } from "./enums/HubWaitKind.enum";
import { type HubItem, type HubWait, toHubItems } from "./hub-model";
import type { HubQuery } from "./hub-query";

/** Loại video của truy vấn theo bộ lọc. */
const QUERY_KINDS: Record<HubKind, VideoKind | undefined> = {
  [HubKind.All]: undefined,
  [HubKind.Episode]: "episode",
  [HubKind.Short]: "short",
  [HubKind.Internal]: "internal",
};

/** Video của kênh đang xem, trước và sau bộ lọc. */
export interface HubData {
  /** Mọi video của kênh đang xem: lịch, câu tóm tắt, danh sách truyện. */
  all: HubItem[];
  /** Video khớp loại, truyện và chữ tìm. */
  filtered: HubItem[];
}

/**
 * @param cards - thẻ video
 * @returns việc đang chờ trình duyệt của video xếp hàng hoặc đang dựng
 */
export async function loadHubWaits(cards: HubCard[]): Promise<Map<number, HubWait>> {
  const ids = cards.filter((card) => card.status === RenderStatus.Queued || card.status === RenderStatus.Rendering).map((card) => card.id);
  if (!ids.length) {
    return new Map();
  }

  const [art, text] = await Promise.all([webArtProgressForDisplay(ids), webTextProgress({ videoIds: ids })]);
  const artWaits = [...art]
    .filter(([, progress]) => progress.done < progress.total)
    .map(([id, progress]) => [id, { kind: HubWaitKind.Art, done: progress.done, total: progress.total }] as const);
  const textWaits = [...text.keys()].map((id) => [id, { kind: HubWaitKind.Text, done: 0, total: 1 }] as const);

  return new Map<number, HubWait>([...artWaits, ...textWaits]);
}

/**
 * @param query - bộ lọc trên địa chỉ
 * @returns video đã xếp nhóm
 */
export async function loadHub(query: HubQuery): Promise<HubData> {
  const channel = await viewChannel();
  const isFiltered = query.kind !== HubKind.All || query.seriesId !== null || Boolean(query.search);
  const filter = { channel, kind: QUERY_KINDS[query.kind], q: query.search, seriesId: query.seriesId, limit: HUB_ROW_LIMIT };
  const everyCard = videoHubCards({ channel, limit: HUB_ROW_LIMIT });
  const matchedCards = isFiltered ? videoHubCards(filter) : null;
  const [cards, matched] = await Promise.all([everyCard, matchedCards]);
  const waits = await loadHubWaits(cards);
  const all = toHubItems({ cards, waits });
  const filtered = matched ? toHubItems({ cards: matched, waits }) : all;

  return { all, filtered };
}
