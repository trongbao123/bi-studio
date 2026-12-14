/** Cột của bảng video đã đăng có thể sắp xếp. */
export enum AnalyticsSortKey {
  /** Lượt xem. */
  Views = "views",
  /** CTR trong cửa sổ insights. */
  Ctr = "ctr",
  /** % xem trung bình trong cửa sổ insights. */
  AvgViewPct = "avgViewPct",
  /** % người xem còn ở phút 2. */
  Min2 = "min2",
  /** % người xem còn ở phút 5. */
  Min5 = "min5",
  /** Ngày đăng. */
  PublishAt = "publishAt",
  /** Mốc đồng bộ số liệu. */
  SyncedAt = "syncedAt",
}
