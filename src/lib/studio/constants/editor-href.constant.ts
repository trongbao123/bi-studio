/** Thứ tự các tham số mở sẵn khi ghép link màn chỉnh video. */
export const EDITOR_QUERY_KEYS = ["v", "asset", "shot"] as const;

/** Tên cờ giữ màn cũ cho video Chuyện đời. */
export const LEGACY_EDITOR_FLAG = "legacy";

/** Giá trị bật cờ giữ màn cũ. */
export const LEGACY_EDITOR_FLAG_ON = "1";

/** Luật `redirects()` của `next.config`: `/videos/<id>/edit` gộp vào `/videos/<id>` bằng 308; query (`seg`, `cue`, `scene`, `asset`, `v`, `shot`) đi qua nguyên vẹn. */
export const LEGACY_EDITOR_REDIRECTS = [
  { source: "/videos/:id(\\d+)/edit", destination: "/videos/:id", permanent: true },
] as const;
