import type { CardId } from "./model";

type NodeOperation =
  | { kind: "scan-trends" }
  | { kind: "existing"; description: string }
  | { kind: "unavailable"; reason: string };

const NODE_OPERATIONS: Record<CardId, NodeOperation> = {
  trends: { kind: "scan-trends" },
  chapter: { kind: "unavailable", reason: "Lần viết dùng dàn ý và ngữ cảnh lúc đó. Mở trang chương để sửa kịch bản hiện tại." },
  seo: { kind: "existing", description: "Dùng Tối ưu SEO bên dưới khi đã có tiêu đề và mô tả." },
  tts: { kind: "unavailable", reason: "Chưa có lệnh đọc lại riêng theo bản kịch bản, giọng và mốc phụ đề của lượt dựng." },
  images: { kind: "unavailable", reason: "Chưa có lệnh vẽ lại riêng theo bộ ảnh tham chiếu và prompt của lượt dựng." },
  i2v: { kind: "unavailable", reason: "Chưa có lệnh tạo lại clip riêng theo ảnh nguồn và cấu hình của lượt dựng." },
  thumbnail: { kind: "unavailable", reason: "Chưa có lệnh dựng lại ảnh bìa cho bản xuất đang xem." },
  video: { kind: "unavailable", reason: "Kết xuất riêng cần bộ cảnh, âm thanh và timeline của đúng bản xuất. Lệnh Render lại chạy toàn bộ video." },
  long: { kind: "unavailable", reason: "Video dài là kết quả của lượt kết xuất, chưa có lệnh chạy riêng từ bản nguồn đã lưu." },
  short: { kind: "unavailable", reason: "Chưa có lệnh dựng lại riêng một Short theo đúng bản nguồn đang xem." },
  youtube: { kind: "existing", description: "Thao tác đăng hoặc thử lại hiện trong mục YouTube khi bản xuất đủ điều kiện." },
};

/** Describe the operation available to a selected inspector node. */
export function nodeOperation(cardId: CardId): NodeOperation {
  return NODE_OPERATIONS[cardId];
}
