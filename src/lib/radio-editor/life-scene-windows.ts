import type { ManualSource } from "../crew/edl-draft";
import type { Scene } from "../flow/progress";

/** Mốc đã ghi khi xuất và tiến độ có thể thuộc lượt dựng sau. */
interface LifeSceneInput {
  /** ID bản dài hiện tại. */
  assetId: number | null;
  /** EDL của trình sửa timeline. */
  source: Pick<ManualSource, "assetId" | "seconds" | "bodyOffset" | "shots"> | null;
  /** Tiến độ dựng dùng để xem trước. */
  scenes: Scene[];
}

/** Chỉ EDL liên tục, phủ bản dài từ giây đầu mới dùng được với runner chỉnh từng đoạn. */
export function lifeSceneWindows({ assetId, source, scenes }: LifeSceneInput) {
  const sameExport = source && source.assetId === assetId && source.bodyOffset === 0;
  if (sameExport) {
    const followsPreviousShot = (shot: ManualSource["shots"][number], index: number) => {
      const previousEnd = source.shots[index - 1]?.end ?? 0;
      const validEnd = Number.isFinite(shot.end) && shot.end > shot.start;

      return shot.start === previousEnd && validEnd;
    };
    const continuous = source.shots.every(followsPreviousShot);
    const last = source.shots.at(-1);
    if (continuous && last?.end === source.seconds) {
      const shotWindow = ({ start, end, id }: ManualSource["shots"][number]) => {
        const file = /^s\d+$/u.test(id) ? `long-img-${Number(id.slice(1))}.jpg` : undefined;

        return { start, end, file, text: "" };
      };
      const windows = source.shots.map(shotWindow);

      return { confirmed: true, windows };
    }
  }
  const windows = scenes.filter(scene => Number.isFinite(scene.start) && Number.isFinite(scene.end) && scene.end > scene.start);

  return { confirmed: false, windows };
}
