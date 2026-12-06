/**
 * Khử trùng bản đăng theo id YouTube: 1 video dài/Short có thể xuất hiện ở 2 dòng DB khác nhau (dữ liệu
 * cũ chưa dọn + dòng mới hơn cùng trỏ một `youtubeVideoId`) — giữ dòng có `episodeId` (id video trong DB)
 * LỚN NHẤT vì đó luôn là bản ghi mới nhất, không phụ thuộc thứ tự truyền vào. Thứ tự xuất hiện trong kết
 * quả theo lần gặp ĐẦU TIÊN trong `list` để bảng không tự xáo vị trí.
 */
export function dedupePublicationsByVideoId<T extends { id: string; episodeId: number }>(list: T[]): T[] {
  const newest = new Map<string, T>();
  for (const item of list) {
    const prior = newest.get(item.id);
    if (!prior || item.episodeId > prior.episodeId) newest.set(item.id, item);
  }
  const order: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    order.push(item.id);
  }
  return order.map((id) => newest.get(id)!);
}
