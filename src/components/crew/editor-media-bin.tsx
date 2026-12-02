import Image from "next/image";
import { Film, FolderOpen } from "lucide-react";
import type { ManualSource } from "@/lib/crew/edl-draft";
import type { EditorSceneMedia } from "@/lib/crew/editor-media";

type ShotCatalog = {
  shots: ManualSource["shots"];
  selected?: string;
  onSelect: (shot: ManualSource["shots"][number]) => void;
};

type MediaBinProps = {
  media: EditorSceneMedia[];
  selected?: string;
  catalog?: ShotCatalog;
  onPreview: (item: EditorSceneMedia) => void;
  onShowExport?: () => void;
};

/** Display shots from the pinned EDL. Video-level attachments have independent asset versions. */
export function EditorMediaBin({ media, selected, catalog, onPreview, onShowExport }: MediaBinProps) {
  return <aside id="editor-media" tabIndex={-1} className="film-panel">
    <h2 className="film-panel-title"><FolderOpen size={15} />Media</h2>
    {onShowExport && <button type="button" className="mb-2 flex w-full items-center gap-2 rounded bg-surface-2 p-2 text-left text-xs"
      onClick={onShowExport}><Film size={14} />Bản xuất đang xem</button>}
    {catalog && <ul aria-label="Cảnh thuộc bản xuất" className="max-h-52 space-y-1 overflow-auto">
      {catalog.shots.map(shot => <li key={shot.id}>
        <button type="button" aria-pressed={!selected && shot.id === catalog.selected} className="flex w-full items-center justify-between gap-1 rounded px-2 py-1.5 text-left text-xs hover:bg-white/5 aria-pressed:bg-cyan-400/10 aria-pressed:text-cyan-200"
          onClick={() => catalog.onSelect(shot)}><span>Cảnh {shot.id}</span><span className="tabular-nums text-muted">{shot.start.toFixed(1)} s</span></button>
      </li>)}
    </ul>}
    {media.length > 0 && <details className="mt-3 border-t border-border pt-2">
      <summary className="cursor-pointer text-xs text-muted">Tệp đính kèm của video ({media.length})</summary>
      <p className="my-2 text-xs text-muted">Chưa xác nhận các tệp này thuộc bản xuất đang xem.</p>
      <ul className="film-media-grid">{media.map(item => <li key={item.name}>
        <button type="button" onClick={() => onPreview(item)} aria-pressed={item.name === selected}
          className="block w-full overflow-hidden rounded border border-border text-left hover:border-cyan-400 aria-pressed:border-cyan-300">
          <Image unoptimized src={item.src} width={160} height={90} loading="lazy" alt="" className="aspect-video w-full object-cover" />
          <span className="block truncate px-2 py-1 text-xs">{item.name}</span>
        </button>
      </li>)}</ul>
    </details>}
  </aside>;
}

/** Preview the versioned attachment independently of the current exported cut. */
export function EditorImagePreview({ image }: { image: EditorSceneMedia }) {
  return <Image unoptimized src={image.src} width={960} height={540} alt={`Tệp đính kèm ${image.name}`}
    className="film-player object-contain" />;
}
