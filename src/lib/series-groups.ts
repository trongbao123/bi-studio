export type ChannelGroup<T> = { channel: string; items: T[] };

/** Gom truyện theo kênh; kênh xếp theo lần xuất hiện đầu tiên, truyện giữ nguyên thứ tự đầu vào. */
export function groupSeriesByChannel<T extends { channel: string }>(cards: readonly T[]): ChannelGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const card of cards) {
    const items = groups.get(card.channel);
    if (items) items.push(card);
    else groups.set(card.channel, [card]);
  }
  return Array.from(groups, ([channel, items]) => ({ channel, items }));
}
