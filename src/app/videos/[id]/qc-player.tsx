"use client";

import { useRef, useState } from "react";
import type { QcMarker } from "./video-detail";

/** Nguồn phát, ảnh bìa và các mốc giây để nhảy tới. */
interface QcPlayerProps {
  /** Địa chỉ file video. */
  src: string;
  /** Ảnh bìa, undefined khi chưa có. */
  poster: string | undefined;
  /** Vạch đỏ ở các cảnh máy QC chê. */
  markers: QcMarker[];
}

/**
 * Player bản xuất kèm dải vạch đỏ: bấm vạch thì nhảy tới cảnh đó. Điều khiển phát là của trình duyệt.
 * @param props - nguồn, ảnh bìa, vạch
 * @returns player
 */
export function QcPlayer({ src, poster, markers }: QcPlayerProps) {
  const player = useRef<HTMLVideoElement>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const jump = (at: number) => {
    const element = player.current;
    if (!element) {
      return;
    }

    element.currentTime = at;
    element.focus();
  };

  if (hasFailed) {
    return (
      <div className="grid min-h-[320px] place-items-center rounded-2xl border border-dashed border-[var(--border-strong,rgba(148,163,255,.24))] bg-[var(--panel,#12141f)] p-6 text-center">
        <div className="space-y-2">
          <p className="text-[26px] font-bold">Chưa mở được video</p>
          <p className="text-base text-[#a9a8bd]">Tệp video chưa tải được. Tải lại trang, hoặc dựng lại nếu vẫn lỗi.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border-strong,rgba(148,163,255,.24))] bg-[var(--panel,#12141f)]">
      <video ref={player} data-qc-player onError={() => setHasFailed(true)} controls preload="metadata" poster={poster} src={src} className="aspect-video w-full bg-[var(--panel-2,#181a28)]">
        <track kind="captions" />
      </video>
      {markers.length > 0 && (
        <div className="space-y-2 px-4 py-3">
          <div className="relative h-6" role="group" aria-label="Các cảnh máy QC chê">
            <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded bg-white/10" />
            {markers.map((marker) => (
              <button key={marker.at} type="button" onClick={() => jump(marker.at)} title={`${marker.time} — ${marker.note}`} aria-label={`Nhảy tới ${marker.time}: ${marker.note}`}
                style={{ left: `${marker.percent}%` }} className="absolute top-0 h-6 w-3 -translate-x-1/2 after:absolute after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2 after:rounded after:bg-[#f05252]" />
            ))}
          </div>
          <p className="text-sm text-[#a9a8bd]">{markers.length} vạch đỏ là các cảnh máy QC thấy chưa ổn. Bấm vào vạch để nhảy tới.</p>
        </div>
      )}
    </div>
  );
}
