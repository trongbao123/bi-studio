"use client";

import { useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { SCENE_PARAM, SEGMENT_PARAM } from "./constants/workbench.constant";
import { parseSelection, sceneHref, selectionHref, type SelectableCue, type SelectableSegment } from "./selection-url";

/** Đoạn và câu của video để đối chiếu với URL. */
export interface WorkbenchSelectionSource {
  /** Đoạn theo thứ tự thời gian. */
  segments: readonly SelectableSegment[];
  /** Câu theo thứ tự thời gian. */
  cues: readonly SelectableCue[];
  /** Đoạn mở sẵn khi URL không có `seg` (đoạn đang dựng). */
  defaultSegment?: number;
}

/**
 * Đường dẫn của trang hiện tại, gồm query và hash.
 *
 * @returns Đường dẫn tương đối của `window.location`.
 */
function currentHref(): string {
  const { pathname, search, hash } = window.location;

  return `${pathname}${search}${hash}`;
}

/**
 * Lựa chọn đoạn/câu của xưởng, lấy URL làm nguồn sự thật.
 *
 * @remarks
 * `select` là người dùng chọn: ghi một mục lịch sử mới để Back quay lại. `follow` là kim phát đi sang đoạn khác:
 * thay mục hiện tại và xoá `cue`, không tua media, nên lịch sử không bị ngập và kim không giật.
 *
 * @param source - Đoạn và câu của video.
 * @returns Đoạn/câu đang chọn, bộ lọc bối cảnh và các thao tác đổi lựa chọn.
 */
export function useWorkbenchSelection({ segments, cues, defaultSegment }: WorkbenchSelectionSource) {
  const params = useSearchParams();
  const selection = useMemo(() => parseSelection({ params, segments, cues, defaultSegment }), [params, segments, cues, defaultSegment]);
  const scene = params.get(SCENE_PARAM);

  const select = useCallback((segmentIndex: number, cueIndex?: number) => {
    const next = selectionHref(window.location.href, { segmentIndex, cueIndex });
    if (next === currentHref()) return false;

    window.history.pushState(null, "", next);

    return true;
  }, []);

  const follow = useCallback((segmentIndex: number) => {
    const urlSegment = new URL(window.location.href).searchParams.get(SEGMENT_PARAM);
    if (urlSegment === String(segmentIndex)) return;

    const next = selectionHref(window.location.href, { segmentIndex });
    window.history.replaceState(null, "", next);
  }, []);

  const filterScene = useCallback((nextScene: string) => {
    const next = sceneHref(window.location.href, nextScene);
    window.history.replaceState(null, "", next);
  }, []);

  return { ...selection, scene, select, follow, filterScene };
}
