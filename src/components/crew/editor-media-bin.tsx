import Image from "next/image";
import { FolderOpen } from "lucide-react";
import type { EditorSceneMedia } from "@/lib/crew/editor-media";

type MediaBinProps = {
  media: EditorSceneMedia[];
  selected?: string;
  onPreview: (item: EditorSceneMedia) => void;
};

/** Keep input assets in a local source viewer while the edited sequence stays at its playhead. */
export function EditorMediaBin({ media, selected, onPreview }: MediaBinProps) {
  return <aside id="editor-media" tabIndex={-1} className="film-panel">
    <h2 className="film-panel-title"><FolderOpen size={15} />Media <span className="ml-auto text-xs text-muted">{media.length}</span></h2>
    {!media.length && <p className="text-xs text-muted">Chưa có ảnh cảnh lưu riêng cho video.</p>}
    <ul className="film-media-grid">{media.map(item => <li key={item.name}>
      <button type="button" onClick={() => onPreview(item)} aria-pressed={item.name === selected}
        className="block w-full overflow-hidden rounded border border-border text-left hover:border-cyan-400 aria-pressed:border-cyan-300">
        <Image unoptimized src={item.src} width={160} height={90} loading="lazy" alt={`Ảnh nguồn cảnh ${item.ordinal + 1}`} className="aspect-video w-full object-cover" />
        <span className="block truncate px-2 py-1 text-xs">Cảnh {item.ordinal + 1}</span>
      </button>
    </li>)}</ul>
  </aside>;
}

/** Preview the exact versioned image selected in the media bin. */
export function EditorImagePreview({ image }: { image: EditorSceneMedia }) {
  return <Image unoptimized src={image.src} width={960} height={540} alt={`Xem ảnh nguồn cảnh ${image.ordinal + 1}`}
    className="film-player object-contain" />;
}
