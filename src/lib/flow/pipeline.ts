import { MAIN_ORDER } from "./layout";
import type { CardId, CardView } from "./model";

/** Màn mặc định của flow: các bước còn áp dụng xếp một hàng theo thứ tự pipeline; bước bỏ qua gom riêng, không chiếm chỗ. */
export type Pipeline = { steps: CardView[]; skipped: CardView[] };

/** Trạng thái đoạn nối giữa hai bước liên tiếp: `done` đã đi qua, `active` đang chảy vào bước đang chạy, `pending` chưa tới. */
export type SegmentTone = "done" | "active" | "pending";

/** Thứ tự bước = thứ tự duyệt cây (MAIN_ORDER): Xu hướng → Viết chương → SEO → Giọng đọc → Ảnh cảnh → Clip động → Thumbnail → Dựng → Video dài → Short → YouTube. */
export function buildPipeline(cards: Record<CardId, CardView>): Pipeline {
  const all = MAIN_ORDER.map((id) => cards[id]);
  return { steps: all.filter((c) => c.state !== "skip"), skipped: all.filter((c) => c.state === "skip") };
}

/** Đoạn nối từ bước `index` sang bước kế: tô theo trạng thái của bước kế (tới bước xong = đã đi qua; bước kế đang chạy = đang chảy). */
export function segmentTone(steps: CardView[], index: number): SegmentTone {
  const next = steps[index + 1];
  if (!next) return "pending";
  if (next.state === "done") return "done";
  if (next.state === "run") return "active";
  return "pending";
}

/** Chỉ số tách để in lớn: `big` là số (6.068 · 12:30 · 3/5), `label` đứng trước, `unit` đứng sau. Không có số → `big` rỗng, cả chuỗi nằm ở `label`. */
export type MetricParts = { label: string; big: string; unit: string };

const METRIC_NUMBER = /^(.*?)(\d[\d.,:/]*\d|\d)(.*)$/;

export function splitMetric(text: string): MetricParts {
  const m = METRIC_NUMBER.exec(text);
  if (!m) return { label: text, big: "", unit: "" };
  return { label: m[1].trim(), big: m[2], unit: m[3].trim() };
}
