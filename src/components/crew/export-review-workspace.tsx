"use client";

import { useRef, useState } from "react";
import { Film, Layers3, SlidersHorizontal } from "lucide-react";
import type { EditorSceneMedia } from "@/lib/crew/editor-media";
import { EditorImagePreview, EditorMediaBin } from "./editor-media-bin";

type ExportReviewProps = { url: string; assetId: number; media: EditorSceneMedia[] };

/** A legacy export has one seekable video track. Shot tools require a matching EDL. */
export function ExportReviewWorkspace({ url, assetId, media }: ExportReviewProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [image, setImage] = useState<EditorSceneMedia>();
  return <div className="film-desk">
    <div className="film-panels">
      <EditorMediaBin media={media} onShowExport={() => setImage(undefined)} onPreview={item => { video.current?.pause(); setImage(item); }} selected={image?.name} />
      <section aria-label="Xem bản xuất" className="film-panel">
        <h2 className="film-panel-title"><Film size={15} />{image ? "Tệp đính kèm của video" : "Bản xuất đã dựng"}</h2>
        <video hidden={Boolean(image)} ref={video} controls preload="metadata" src={url} className="film-player"
          onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
          onTimeUpdate={event => setPosition(event.currentTarget.currentTime)} />
        {image && <div className="space-y-2"><EditorImagePreview image={image} />
          <button type="button" className="btn-secondary" onClick={() => setImage(undefined)}>Trở lại video</button></div>}
      </section>
      <aside className="film-panel"><h2 className="film-panel-title"><SlidersHorizontal size={15} />Thuộc tính</h2>
        <dl className="grid grid-cols-2 gap-2 text-sm"><dt className="text-muted">Bản xuất</dt><dd>#{assetId}</dd>
        <dt className="text-muted">Chế độ</dt><dd>Xem video</dd></dl>
        <p className="mt-3 text-xs text-muted">Bản xuất này chưa có timeline chỉnh sửa theo cảnh.</p>
      </aside>
    </div>
    <section className="film-panel"><h2 className="film-panel-title"><Layers3 size={15} />Timeline</h2>
      <label className="flex items-center gap-3 text-sm">Video
        <input aria-label="Vị trí phát bản xuất" className="h-10 w-full accent-cyan-300" type="range" min={0} max={duration} step="0.1" value={position}
          disabled={!duration} onChange={event => { if (video.current) { setImage(undefined); video.current.currentTime = Number(event.currentTarget.value); } }} />
      </label>
    </section>
  </div>;
}

