import type { TraceBucket } from "@/lib/ai/trace-model";
import { formatDurationMs, MISSING } from "./team-format";

/** Điểm giữa của một cột (tỉ lệ bề rộng cột). */
const CENTER_OFFSET = 0.5;

/** Số nhãn trục hoành tối đa. */
const MAX_X_LABELS = 12;

/** Số vạch ngang của biểu đồ. */
const GRID_STEPS = 4;

/** Chiều cao khung biểu đồ khi vẽ đường độ trễ (đơn vị viewBox). */
const LINE_VIEW_HEIGHT = 100;

/** Giá trị tròn gần nhất không nhỏ hơn `value` để trục có số đẹp. */
const NICE_STEPS: readonly number[] = [1, 2, 5, 10];

/**
 * Làm tròn lên một mốc "đẹp" (1, 2, 5, 10 nhân luỹ thừa 10).
 * @param value - giá trị lớn nhất cần chứa
 * @returns mốc đẹp không nhỏ hơn giá trị
 */
function niceCeil(value: number): number {
  if (value <= 1) return 1;

  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = NICE_STEPS.find((candidate) => candidate * magnitude >= value) ?? NICE_STEPS[NICE_STEPS.length - 1];

  return step * magnitude;
}

/**
 * Biểu đồ cột (thành công, lỗi) kèm đường độ trễ TB; không có lượt gọi thì không vẽ.
 * @param props - các cột thời gian
 * @param props.buckets - cột biểu đồ từ cũ đến mới
 * @returns biểu đồ SVG/HTML, hoặc ghi chú rỗng
 */
export function TraceChart({ buckets }: { buckets: TraceBucket[] }) {
  const peakCalls = Math.max(0, ...buckets.map((bucket) => bucket.ok + bucket.failed));
  if (peakCalls === 0) return <p className="ag-pad ag-t3 ag-mute">Chưa có lượt gọi trong khoảng này.</p>;

  const top = niceCeil(peakCalls);
  const peakLatency = Math.max(...buckets.map((bucket) => bucket.avgMs ?? 0));
  const latencyTop = Math.max(peakLatency, 1);
  const toPoint = (bucket: TraceBucket, index: number): string[] => {
    if (bucket.avgMs === null) return [];

    const x = ((index + CENTER_OFFSET) / buckets.length) * LINE_VIEW_HEIGHT;
    const y = LINE_VIEW_HEIGHT - (bucket.avgMs / latencyTop) * LINE_VIEW_HEIGHT;
    const point = `${x.toFixed(2)},${y.toFixed(2)}`;

    return [point];
  };
  const points = buckets.flatMap(toPoint);
  const stride = Math.ceil(buckets.length / MAX_X_LABELS);
  const tickAt = (_: unknown, step: number) => {
    const value = (top / GRID_STEPS) * step;

    return Math.round(value);
  };
  const axis = Array.from({ length: GRID_STEPS + 1 }, tickAt);

  return (
    <div className="ag-chart">
      <div className="ag-legend">
        <span><i className="ag-sq ag-sq-ok" />Thành công</span>
        <span><i className="ag-sq ag-sq-bad" />Lỗi</span>
        <span><i className="ag-ln" />Độ trễ TB</span>
      </div>
      <div className="ag-plot" role="img" aria-label={`Biểu đồ lượt gọi, đỉnh ${peakCalls} lượt, độ trễ TB cao nhất ${formatDurationMs(peakLatency || null)}`}>
        <div className="ag-ax ag-l">{axis.map((tick) => <span key={tick}>{tick}</span>)}</div>
        <div className="ag-field">
          <div className="ag-bars">
            {buckets.map((bucket) => (
              <div key={bucket.label} className="ag-c" title={`${bucket.label}: ${bucket.ok} xong, ${bucket.failed} lỗi, TB ${bucket.avgMs === null ? MISSING : formatDurationMs(bucket.avgMs)}`}>
                <div className="ag-ok" style={{ height: `${(bucket.ok / top) * 100}%` }} />
                <div className="ag-er" style={{ height: `${(bucket.failed / top) * 100}%` }} />
              </div>
            ))}
          </div>
          <svg className="ag-lat" viewBox={`0 0 ${LINE_VIEW_HEIGHT} ${LINE_VIEW_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true"><polyline points={points.join(" ")} /></svg>
        </div>
        <div className="ag-ax ag-r"><span>{formatDurationMs(latencyTop)}</span><span>{formatDurationMs(0)}</span></div>
        <div className="ag-xl">{buckets.map((bucket, index) => <span key={bucket.label}>{index % stride === 0 ? bucket.label : ""}</span>)}</div>
      </div>
    </div>
  );
}
