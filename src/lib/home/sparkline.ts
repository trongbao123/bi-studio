import { SPARK_MARGIN, SPARK_MIN_POINTS, SPARK_PADDING, SPARK_PARTIAL_DAYS } from "./constants/home.constant";

/** Điểm lượt xem một ngày. */
export interface SparkPoint {
  /** Ngày yyyy-mm-dd. */
  day: string;
  /** Lượt xem. */
  views: number;
}

/** Đường vẽ sparkline. */
export interface Sparkline {
  /** Đường liền, tới ngày đủ số liệu. */
  solidPath: string;
  /** Đường đứt cho các ngày cuối chưa đủ số; nối tiếp từ đường liền. */
  dashedPath: string;
  /** Vùng tô dưới đường. */
  areaPath: string;
  /** Chiều rộng khung. */
  width: number;
  /** Chiều cao khung. */
  height: number;
}

/**
 * Chuỗi đường từ các toạ độ.
 * @param coordinates - toạ độ [x, y]
 * @returns path "M x y L x y …"
 */
function pathOf(coordinates: [number, number][]): string {
  const commands = coordinates.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`);

  const joined = commands.join(" ");

  return joined.replace(/ L/g, "L");
}

/**
 * Sparkline lượt xem theo ngày: đường liền, hai ngày cuối nét đứt.
 * @param points - lượt xem theo ngày, tăng dần; null khi chưa có
 * @param width - chiều rộng khung
 * @param height - chiều cao khung
 * @returns các đường; null khi dưới 3 điểm
 */
export function buildSparkline(points: SparkPoint[] | null, width: number, height: number): Sparkline | null {
  if (points === null || points.length < SPARK_MIN_POINTS) {
    return null;
  }

  const values = points.map((point) => point.views);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const stepX = width / (points.length - 1);
  const usable = height - SPARK_MARGIN;
  const coordinates = values.map((value, index): [number, number] => [index * stepX, height - SPARK_PADDING - ((value - min) / range) * usable]);
  const cut = coordinates.length - 1 - SPARK_PARTIAL_DAYS;
  const solidPath = pathOf(coordinates.slice(0, cut + 1));
  const dashedPath = pathOf(coordinates.slice(cut));
  const areaPath = `${pathOf(coordinates)} L${width} ${height} L0 ${height} Z`;

  return { solidPath, dashedPath, areaPath, width, height };
}
