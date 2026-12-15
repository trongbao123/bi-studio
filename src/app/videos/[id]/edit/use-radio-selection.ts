import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import type { RadioEditorModel } from "@/lib/radio-editor/types";

/** Đoạn trong danh sách bên trái. */
const SEGMENT_PARAM = "seg";
/** Câu được chọn trên làn Lời. */
const CUE_PARAM = "cue";
/** Bối cảnh đang lọc trong kho clip. */
const SCENE_PARAM = "scene";

/** Ghi lựa chọn vào lịch sử trình duyệt, giữ các tham số không liên quan. */
function selectSegment(index: number, cueIndex?: number) {
  const url = new URL(window.location.href);
  url.searchParams.set(SEGMENT_PARAM, String(index));
  url.searchParams.delete(SCENE_PARAM);
  if (cueIndex === undefined) url.searchParams.delete(CUE_PARAM);
  else url.searchParams.set(CUE_PARAM, String(cueIndex));
  if (url.href === window.location.href) return false;

  window.history.pushState(null, "", url.href);

  return true;
}

/** Thay bộ lọc ở cùng đoạn, giữ nguyên điểm quay lại của nút Back. */
function filterScene(scene: string) {
  const url = new URL(window.location.href);
  url.searchParams.set(SCENE_PARAM, scene);
  window.history.replaceState(null, "", url.href);
}

/** Các nhịp cập nhật đồng hồ phát lại dùng chung kết quả tìm câu trên URL. */
export function useRadioSelection(model: RadioEditorModel) {
  const params = useSearchParams();
  const selectedSegment = params.get(SEGMENT_PARAM);
  const selectedCue = params.get(CUE_PARAM);
  const scene = params.get(SCENE_PARAM);
  const segment = model.segments.find((item) => String(item.index) === selectedSegment) ?? model.segments[0];
  const cue = useMemo(() => {
    const inSegment = model.cues.filter((item) => item.segmentIndex === segment?.index);
    const match = inSegment.find((item) => String(item.index) === selectedCue);

    return match ?? inSegment[0];
  }, [model.cues, segment, selectedCue]);
  const selectionKey = `${segment?.index}/${selectedCue ?? ""}`;
  const initialTime = selectedCue !== null && cue ? cue.start : (segment?.start ?? 0);

  return { scene, segment, cue, selectionKey, initialTime, selectSegment, filterScene };
}
