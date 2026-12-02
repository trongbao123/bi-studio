"use client";

import { EditorImagePreview, EditorMediaBin } from "./editor-media-bin";
import { ArrowRightLeft, Captions, FolderOpen, Music2, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type MouseEvent, type ReactNode, type TransitionStartFunction } from "react";
import { queueManualEdlRender, saveEdlDraft, uploadManualEdlImage } from "@/app/studio/edit/actions";
import { publishReviewedVideoAction } from "@/app/actions";
import { CHANNEL_STYLE, SFX_TYPES } from "@/lib/crew/channel-style";
import { applyEdlOperations, MAX_IMAGE_NOTE_LENGTH, type EdlEditOp } from "@/lib/crew/edl-edit";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { bodyTimeOf, previewTimeOf, type EditorSceneMedia } from "@/lib/crew/editor-media";
import { AiEditingContext } from "./ai-editing-context";
import { EditorWaveform } from "./editor-waveform";

const PERCENT_SCALE = 100;
const TIME_STEP_SECONDS = 0.1;
const MUSIC_GAIN_STEP = 0.05;
const SECONDS_PER_MINUTE = 60;
const COLD_OPEN_ROWS = 3;
const TOOL_ICON_SIZE = 16;
const CAMERA_ZOOM_STEP = 0.01;
const RULER_MARKS = [0, 0.25, 0.5, 0.75, 1] as const;
const TRACK_COLORS = {
  video: "border-blue-400/70 bg-blue-800/60",
  audio: "border-emerald-400/70 bg-emerald-800/55",
  effects: "border-violet-400/70 bg-violet-800/60",
  captions: "border-fuchsia-400/70 bg-fuchsia-800/60",
} as const;
const MIN_TIMELINE_WIDTH = 620;
const TIMELINE_ZOOM_KEY = "studio-editor-zoom";
const TIMELINE_ZOOM_EVENT = "studio-editor-zoom-change";
const TIMELINE_ZOOM = [1, 1.5, 2, 3, 4] as const;
const DEFAULT_ZOOM = TIMELINE_ZOOM[0];

function readZoom() {
  try {
    return TIMELINE_ZOOM.find((level) => String(level) === window.localStorage.getItem(TIMELINE_ZOOM_KEY)) ?? DEFAULT_ZOOM;
  } catch {
    return DEFAULT_ZOOM;
  }
}

function subscribeZoom(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(TIMELINE_ZOOM_EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(TIMELINE_ZOOM_EVENT, notify);
  };
}

function formatPlayhead(seconds: number) {
  const nearestTick = Math.round(seconds / TIME_STEP_SECONDS) * TIME_STEP_SECONDS;
  const minutes = Math.floor(nearestTick / SECONDS_PER_MINUTE);
  return `${minutes}:${(nearestTick - minutes * SECONDS_PER_MINUTE).toFixed(1).padStart(4, "0")}`;
}

type TimelineEditorProps = {
  videoId: number;
  url: string;
  source: ManualSource;
  savedOps: EdlEditOp[];
  media: EditorSceneMedia[];
  initialShotId?: string;
  assistant?: ReactNode;
  canRender: boolean;
  canPublish: boolean;
};

type EditHistory = { ops: EdlEditOp[]; cursor: number; error?: string; assistantConflict?: boolean };
type Segment = { key: string; start: number; end: number; label: string };
type TrackProps = {
  label: string;
  segments: Segment[];
  seconds: number;
  onSelect: (segment: Segment) => void;
  playhead: number;
  color: keyof typeof TRACK_COLORS;
  selected?: string;
};

function TimelineTrack({ label, segments, seconds, onSelect, playhead, color, selected }: TrackProps) {
  return (
    <div className="grid grid-cols-[5rem_1fr] items-center gap-2 border-b border-white/10 py-1.5">
      <span className="text-xs text-muted">{label}</span>
      <div className="relative h-11 overflow-hidden rounded bg-surface-2">
        {RULER_MARKS.slice(1, -1).map((fraction) => <span key={fraction} aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-border/60" style={{ left: `${fraction * PERCENT_SCALE}%` }} />)}
        {segments.map((segment) => (
          <button key={segment.key} type="button" title={segment.label}
            aria-label={`${segment.label}, ${segment.start.toFixed(1)} giây`}
            onClick={() => onSelect(segment)}
            aria-pressed={selected === undefined ? undefined : segment.key === selected}
            className={`absolute inset-y-0 truncate rounded border px-1.5 text-left text-xs hover:z-10 focus-visible:z-10 ${TRACK_COLORS[color]} ${segment.key === selected ? "ring-2 ring-inset ring-gold" : ""}`}
            style={{ left: `${segment.start / seconds * PERCENT_SCALE}%`, width: `${(segment.end - segment.start) / seconds * PERCENT_SCALE}%`, minWidth: 4 }}
          >{segment.label}</button>
        ))}
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-20 w-px bg-gold" style={{ left: `${playhead / seconds * PERCENT_SCALE}%` }} />
      </div>
    </div>
  );
}

type ShotToolsProps = {
  shot: ManualSource["shots"][number];
  style: ManualSource["edl"]["shots"][number];
  source: ManualSource;
  apply: (op: EdlEditOp) => void;
  upload?: (form: FormData, shotId: string) => void;
};

function ShotTools({ shot, style, source, apply, upload }: ShotToolsProps) {
  const channel = CHANNEL_STYLE[source.channel];
  return (
    <section className="space-y-3 rounded border border-white/10 p-3">
      <h2 className="text-sm font-semibold">Cảnh {shot.id} · {shot.start.toFixed(1)}–{shot.end.toFixed(1)} giây</h2>
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1 text-xs">Chuyển cảnh
          <select value={style.transitionIn.type} onChange={(event) => apply({
            type: "setTransition", shotId: shot.id,
            transition: { ...style.transitionIn, type: event.target.value as typeof style.transitionIn.type },
          })} className="input">
            {channel.transitions.map((transition) => <option key={transition}>{transition}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs">Máy quay
          <select value={style.camera.move} onChange={(event) => apply({
            type: "setCamera", shotId: shot.id, camera: { ...style.camera, move: event.target.value as typeof style.camera.move },
          })} className="input">
            {channel.cameraMoves.map((move) => <option key={move}>{move}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs">Màu
          <select value={style.grade} onChange={(event) => apply({ type: "setGrade", shotId: shot.id, grade: event.target.value as typeof style.grade })}
            className="input">
            {channel.grades.map((grade) => <option key={grade}>{grade}</option>)}
          </select>
        </label>
      </div>
      <form className="grid grid-cols-2 gap-2 text-xs" action={(form) => apply({
        type: "setCamera", shotId: shot.id, camera: {
          ...style.camera, zoomFrom: Number(form.get("zoomFrom")), zoomTo: Number(form.get("zoomTo")),
        },
      })}>
        <label className="grid min-w-0 gap-1">Zoom đầu
          <input className="input w-full" type="number" name="zoomFrom" min={1} max={channel.maxZoom} step={CAMERA_ZOOM_STEP} defaultValue={style.camera.zoomFrom} required />
        </label>
        <label className="grid min-w-0 gap-1">Zoom cuối
          <input className="input w-full" type="number" name="zoomTo" min={1} max={channel.maxZoom} step={CAMERA_ZOOM_STEP} defaultValue={style.camera.zoomTo} required />
        </label>
        <button type="submit" className="btn-secondary col-span-2">Lưu zoom vào nháp</button>
      </form>
      {(source.channel !== "lich-su" || shot.kind === "art") && (
        <form className="flex flex-wrap items-end gap-2" action={(form) => {
          const note = form.get("note");
          if (typeof note === "string" && note.trim()) apply({ type: "replaceImage", shotId: shot.id, source: { kind: "ai", note } });
        }}>
          <label className="grid gap-1 text-xs">Ghi chú vẽ lại ảnh
            <input className="input" name="note" required maxLength={MAX_IMAGE_NOTE_LENGTH} />
          </label>
          <button type="submit" className="btn-secondary">Thêm yêu cầu vẽ lại</button>
        </form>
      )}
      {upload && (source.channel !== "lich-su" || shot.kind === "art") && (
        <form className="flex flex-wrap items-end gap-2" action={(form) => upload(form, shot.id)}>
          <label className="grid gap-1 text-xs">Ảnh thay thế
            <input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="input" required />
          </label>
          <button type="submit" className="btn-secondary">Tải ảnh lên</button>
        </form>
      )}
    </section>
  );
}

type AudioToolsProps = { draft: ReturnType<typeof applyEdlOperations>; source: ManualSource; apply: (op: EdlEditOp) => void };

function AudioTools({ draft, source, apply }: AudioToolsProps) {
  return (
    <section className="space-y-3 rounded border border-white/10 p-3">
      <h2 className="text-sm font-semibold">Âm thanh</h2>
      <div className="max-h-56 space-y-2 overflow-auto">
        {draft.edl.music.map((music, index) => (
          <form key={music.from} className="flex flex-wrap items-end gap-2 text-xs" action={(form) => {
            const gain = Number(form.get("gain"));
            const swell = form.get("swell");
            apply({ type: "setMusic", index, music: {
              ...music, gain, mood: String(form.get("mood")),
              swellAt: typeof swell === "string" && swell.trim() ? [Number(swell)] : [],
            } });
          }}>
            <span>Nhạc {music.from.toFixed(1)}–{music.to.toFixed(1)}s</span>
            <label>Mood <input className="input w-24" name="mood" defaultValue={music.mood} required /></label>
            <label>Âm lượng <input className="input w-20" name="gain" type="number" min={0} max={1} step={MUSIC_GAIN_STEP} defaultValue={music.gain} /></label>
            <label>Nhấn tại <input className="input w-24" name="swell" type="number" min={music.from} max={music.to} step={TIME_STEP_SECONDS} defaultValue={music.swellAt[0]} /></label>
            <button type="submit" className="btn-secondary">Áp dụng</button>
          </form>
        ))}
        {draft.edl.sfx.map((event, index) => (
          <form key={`${event.type}-${event.at}-${index}`} className="flex flex-wrap items-end gap-2 text-xs" action={(form) => {
            apply({ type: "moveSfx", index, at: Number(form.get("at")) });
          }}>
            <span>{event.type}</span>
            <label>Tại giây <input className="input w-24" name="at" type="number" min={0} max={source.seconds} step={TIME_STEP_SECONDS} defaultValue={event.at} /></label>
            <button type="submit" className="btn-secondary">Dời</button>
            <button type="button" className="btn-secondary" onClick={() => apply({ type: "removeSfx", index })}>Xóa</button>
          </form>
        ))}
      </div>
      <form className="flex flex-wrap items-end gap-2 text-xs" action={(form) => apply({
        type: "addSfx", event: { type: form.get("type") as typeof SFX_TYPES[number], at: Number(form.get("at")), duration: 1, gain: 0.6 },
      })}>
        <label>Hiệu ứng <select name="type" className="input">{SFX_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
        <label>Tại giây <input className="input w-24" name="at" type="number" min={0} max={source.seconds} step={TIME_STEP_SECONDS} required /></label>
        <button type="submit" className="btn-secondary">Thêm SFX</button>
      </form>
    </section>
  );
}

type EditorInspectorProps = {
  source: ManualSource;
  draft: ReturnType<typeof applyEdlOperations>;
  selectedShot?: ShotToolsProps["shot"];
  selectedStyle?: ShotToolsProps["style"];
  inspector: "shot" | "audio";
  setInspector: (inspector: "shot" | "audio") => void;
  apply: ShotToolsProps["apply"];
  upload?: ShotToolsProps["upload"];
};

function EditorInspector({ source, draft, selectedShot, selectedStyle, inspector, setInspector, apply, upload }: EditorInspectorProps) {
  return (
        <aside aria-label="Thuộc tính" className="min-w-0 space-y-3 rounded-xl border border-border bg-surface-2 p-3">
          <h2 className="text-sm font-semibold">Thuộc tính</h2>
          <div className="flex gap-2" role="group" aria-label="Chọn công cụ dựng">
            <button type="button" aria-pressed={inspector === "shot"} className="btn-secondary aria-pressed:border-gold" onClick={() => setInspector("shot")}>Cảnh</button>
            <button type="button" aria-pressed={inspector === "audio"} className="btn-secondary aria-pressed:border-gold" onClick={() => setInspector("audio")}>Âm thanh</button>
          </div>
          {inspector === "shot" && selectedShot && selectedStyle && <ShotTools key={`${selectedShot.id}:${selectedStyle.camera.zoomFrom}:${selectedStyle.camera.zoomTo}`} shot={selectedShot} style={selectedStyle} source={source} apply={apply} upload={upload} />}
          {inspector === "shot" && draft.edl.coldOpen.seconds > 0 && (
            <form className="flex flex-wrap items-end gap-2" action={(form) => apply({ type: "setColdOpen", shotIds: form.getAll("shot").map(String) })}>
              <label className="grid gap-1 text-xs">Cảnh mở đầu ({draft.edl.coldOpen.seconds.toFixed(1)}s)
                <select multiple className="input" name="shot" defaultValue={draft.edl.coldOpen.shotIds} size={COLD_OPEN_ROWS}>
                  {source.shots.map((shot) => <option key={shot.id} value={shot.id}>{shot.id} · {shot.start.toFixed(1)}s</option>)}
                </select>
              </label>
              <button type="submit" className="btn-secondary">Áp dụng mở đầu</button>
            </form>
          )}
          {inspector === "audio" && <AudioTools draft={draft} source={source} apply={apply} />}
        </aside>
  );
}

type TimelineBoardProps = {
  source: ManualSource;
  draft: ReturnType<typeof applyEdlOperations>;
  url: string;
  playhead: number;
  selectedShotId?: string;
  onSeek: (seconds: number) => void;
  onShot: (id: string) => void;
  onAudio: () => void;
};

function TimelineBoard({ source, draft, url, playhead, selectedShotId, onSeek, onShot, onAudio }: TimelineBoardProps) {
  const zoom = useSyncExternalStore(subscribeZoom, readZoom, () => DEFAULT_ZOOM);
  const [zoomError, setZoomError] = useState(false);
  const seek = (segment: Segment) => onSeek(segment.start);
  const imageSegments = source.shots.map(({ id, start, end, kind }) => ({ key: id, start, end, label: `Cảnh ${id}${kind ? ` · ${kind}` : ""}` }));
  const musicSegments = draft.edl.music.map((music, index) => ({ key: String(index), start: music.from, end: music.to, label: music.mood }));
  const sfxSegments = draft.edl.sfx.map((event, index) => ({ key: String(index), start: event.at, end: event.at + event.duration, label: event.type }));
  const narration = source.cues.map((cue, index) => ({ key: String(index), start: cue.start, end: cue.end, label: cue.text }));

  return (
      <section id="editor-timeline" tabIndex={-1} aria-label="Timeline" className="glass min-w-0 space-y-2 rounded-xl p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Timeline</h2>
          <label className="flex items-center gap-2 text-xs text-muted">Thu phóng
            <select className="input" value={zoom} onChange={(event) => {
              try {
                window.localStorage.setItem(TIMELINE_ZOOM_KEY, event.currentTarget.value);
                window.dispatchEvent(new Event(TIMELINE_ZOOM_EVENT));
                setZoomError(false);
              } catch {
                setZoomError(true);
              }
            }}>
              {TIMELINE_ZOOM.map((level) => <option key={level} value={level}>{level}×</option>)}
            </select>
          </label>
        </div>
        {zoomError && <p role="status" className="text-xs text-muted">Không lưu được mức thu phóng.</p>}
        <div className="max-w-full overflow-x-auto">
          <div style={{ minWidth: MIN_TIMELINE_WIDTH * zoom, width: `${zoom * PERCENT_SCALE}%` }}>
            <label className="grid grid-cols-[5rem_1fr] items-center gap-2 py-2 text-xs text-muted">Vị trí phát
              <input type="range" aria-label="Vị trí phát trên timeline" className="w-full accent-gold" min={0} max={source.seconds}
                step={TIME_STEP_SECONDS} value={playhead} onChange={(event) => onSeek(Number(event.currentTarget.value))} />
            </label>
            <div className="grid grid-cols-[5rem_1fr] items-center gap-2 pb-1">
              <span className="text-xs text-muted">Mốc</span>
              <div className="flex justify-between font-mono text-xs tabular-nums text-muted">
                {RULER_MARKS.map((fraction) => <time key={fraction}>{formatPlayhead(fraction * source.seconds)}</time>)}
              </div>
            </div>
            <TimelineTrack color="captions" label="Phụ đề" segments={narration} seconds={source.seconds} playhead={playhead} onSelect={seek} />
            <TimelineTrack color="effects" label="Hiệu ứng" segments={sfxSegments} seconds={source.seconds} playhead={playhead}
              onSelect={(segment) => { onAudio(); seek(segment); }} />
            <TimelineTrack color="video" label="Video" segments={imageSegments} seconds={source.seconds} playhead={playhead} selected={selectedShotId}
              onSelect={(segment) => { onShot(segment.key); seek(segment); }} />
            <TimelineTrack color="audio" label="Nhạc" segments={musicSegments} seconds={source.seconds} playhead={playhead}
              onSelect={(segment) => { onAudio(); seek(segment); }} />
            <div className="grid grid-cols-[5rem_1fr] items-center gap-2 py-1.5">
              <span className="text-xs text-muted">Dạng sóng</span>
              <EditorWaveform url={url} seconds={source.seconds} bodyOffset={source.bodyOffset} />
            </div>
          </div>
        </div>
      </section>
  );
}

type EditorActionsProps = {
  videoId: number;
  assetId: number;
  history: EditHistory;
  setHistory: (update: (previous: EditHistory) => EditHistory) => void;
  canRender: boolean;
  canPublish: boolean;
  pending: boolean;
  assistantPending: boolean;
  startTransition: TransitionStartFunction;
  setMessage: (message: string) => void;
  onPersisted: (ops: EdlEditOp[]) => void;
  persistedOps: readonly EdlEditOp[];
};

function EditorActions({ videoId, assetId, history, setHistory, canRender, canPublish, pending, assistantPending, startTransition, setMessage, onPersisted, persistedOps }: EditorActionsProps) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={history.cursor === 0} onClick={() => setHistory((prev) => ({ ...prev, cursor: prev.cursor - 1, error: undefined }))}>Hoàn tác</button>
        <button type="button" className="btn-secondary" disabled={history.cursor === history.ops.length} onClick={() => setHistory((prev) => ({ ...prev, cursor: prev.cursor + 1, error: undefined }))}>Làm lại</button>
        <button type="button" className="btn-primary" disabled={pending || assistantPending || history.assistantConflict} onClick={() => startTransition(async () => {
          const ops = history.ops.slice(0, history.cursor);
          const result = await saveEdlDraft(videoId, { sourceAssetId: assetId, ops }, persistedOps);
          if ("ok" in result) onPersisted(ops);
          setMessage("error" in result ? result.error : "Đã lưu nháp.");
        })}>Lưu nháp</button>
        {canRender && <button type="button" className="btn-secondary" disabled={pending || assistantPending || history.assistantConflict || history.cursor === 0} onClick={() => startTransition(async () => {
          const ops = history.ops.slice(0, history.cursor);
          const result = await queueManualEdlRender(videoId, { sourceAssetId: assetId, ops }, persistedOps);
          if ("ok" in result) onPersisted(ops);
          setMessage("error" in result ? result.error : "Đã xếp lượt dựng lại.");
        })}>Dựng lại</button>}
        {canPublish && <button type="button" className="btn-secondary" disabled={pending || assistantPending || history.assistantConflict || history.cursor > 0} onClick={() => startTransition(async () => {
          const result = await publishReviewedVideoAction({ videoId, reviewedAssetId: assetId });
          setMessage(result.error ?? ("ok" in result ? result.ok : undefined) ?? "Đã xếp lượt đăng.");
        })}>Đăng bản đã dựng</button>}
      </div>
      {canPublish && history.cursor > 0 && <p className="text-xs text-muted">Dựng lại hoặc hoàn tác nháp trước khi đăng bản đang xem.</p>}
      {!canRender && <p className="text-xs text-muted">Dựng lại chưa khả dụng cho bản xuất này.</p>}
    </>
  );
}

type InspectorMode = "shot" | "audio";

function EditorToolRail({ onInspector }: { onInspector: (mode: InspectorMode) => void }) {
  function focusToolPanel(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const panel = document.getElementById(event.currentTarget.hash.slice(1));
    if (!panel) return;
    event.preventDefault();
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "nearest" });
  }
  return (
    <nav aria-label="Công cụ chỉnh sửa" className="flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-2">
      <a href="#editor-media" onClick={focusToolPanel} className="btn-secondary inline-flex items-center gap-2"><FolderOpen size={TOOL_ICON_SIZE} aria-hidden /> Media</a>
      <a href="#editor-properties" onClick={event => { onInspector("audio"); focusToolPanel(event); }} className="btn-secondary inline-flex items-center gap-2"><Music2 size={TOOL_ICON_SIZE} aria-hidden /> Âm thanh</a>
      <a href="#editor-properties" onClick={event => { onInspector("audio"); focusToolPanel(event); }} className="btn-secondary inline-flex items-center gap-2"><Sparkles size={TOOL_ICON_SIZE} aria-hidden /> Hiệu ứng</a>
      <a href="#editor-properties" onClick={event => { onInspector("shot"); focusToolPanel(event); }} className="btn-secondary inline-flex items-center gap-2"><ArrowRightLeft size={TOOL_ICON_SIZE} aria-hidden /> Chuyển cảnh</a>
      <a href="#editor-timeline" onClick={focusToolPanel} aria-label="Đến timeline phụ đề" className="btn-secondary inline-flex items-center gap-2"><Captions size={TOOL_ICON_SIZE} aria-hidden /> Phụ đề</a>
    </nav>
  );
}

function matchesPersistedDraft({ ops, cursor }: EditHistory, persistedOps: readonly EdlEditOp[]): boolean {
  return JSON.stringify(ops.slice(0, cursor)) === JSON.stringify(persistedOps);
}

type EditorPlaybackInput = {
  source: ManualSource;
  initialShotId?: string;
  onError: (message: string) => void;
};

function useEditorPlayback({ source, initialShotId, onError }: EditorPlaybackInput) {
  const preview = useRef<HTMLVideoElement>(null);
  const [previewTime, setPreviewTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const navigationStart = source.shots.find(({ id }) => id === initialShotId)?.start;
  const videoBounds = { bodyOffset: source.bodyOffset, seconds: source.seconds };
  const playhead = bodyTimeOf({ ...videoBounds, previewTime });

  useEffect(() => {
    const video = preview.current;
    if (!video || navigationStart === undefined || !video.readyState) return;
    video.currentTime = previewTimeOf({ bodyTime: navigationStart, bodyOffset: source.bodyOffset, seconds: source.seconds });
  }, [navigationStart, initialShotId, source.bodyOffset, source.seconds]);

  const seekToAbsolute = useCallback((time: number) => {
    if (!preview.current || !Number.isFinite(time)) return;
    const nextTime = Math.min(source.seconds + source.bodyOffset, Math.max(0, time));
    preview.current.currentTime = nextTime;
    setPreviewTime(nextTime);
  }, [source.bodyOffset, source.seconds]);

  function seekTo(bodyTime: number) {
    seekToAbsolute(previewTimeOf({ ...videoBounds, bodyTime }));
  }

  async function togglePlayback() {
    const video = preview.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    try {
      await video.play();
    } catch {
      onError("Không phát được bản xuất.");
    }
  }

  return { preview, previewTime, setPreviewTime, playing, setPlaying, navigationStart, playhead, seekTo, seekToAbsolute, togglePlayback };
}

function useEditorSelection(initialShotId: string | undefined, shots: ManualSource["shots"]) {
  const [selection, setSelection] = useState<{ shotId: string; navigationShot?: string }>();
  const [inspector, setInspector] = useState<InspectorMode>("shot");
  const selectedShotId = (selection?.navigationShot === initialShotId ? selection?.shotId : undefined) ?? initialShotId ?? shots[0]?.id;
  const selectedShot = shots.find(({ id }) => id === selectedShotId);
  function selectShot(shotId: string) {
    setSelection({ shotId, navigationShot: initialShotId });
    setInspector("shot");
  }
  return { inspector, setInspector, selectedShotId, selectedShot, selectShot };
}

/** Bám mốc của bản xuất gốc khi xem trước và chỉ ghi thao tác khi người dùng lưu. */
export function TimelineEditor({ videoId, url, source, savedOps, media, initialShotId, assistant, canRender, canPublish }: TimelineEditorProps) {
  const [history, setHistory] = useState<EditHistory>({ ops: savedOps, cursor: savedOps.length });
  const [persistedOverride, setPersistedOps] = useState<EdlEditOp[]>();
  const persistedOps = persistedOverride ?? savedOps;
  const draftDirty = history.assistantConflict === true || !matchesPersistedDraft(history, persistedOps);
  const { inspector, setInspector, selectedShotId, selectedShot, selectShot } = useEditorSelection(initialShotId, source.shots);
  const [message, setMessage] = useState<string | null>(null);
  const { preview, previewTime, setPreviewTime, playing, setPlaying, navigationStart, playhead, seekTo, seekToAbsolute, togglePlayback } =
    useEditorPlayback({ source, initialShotId, onError: setMessage });
  const [pending, startTransition] = useTransition();
  const [assistantPending, setAssistantPending] = useState(false);
  const [sourcePreview, setSourcePreview] = useState<EditorSceneMedia>();
  const draft = useMemo(() => applyEdlOperations({ ...source, ops: history.ops.slice(0, history.cursor) }), [source, history]);
  const selectedStyle = draft.edl.shots.find(({ shotId }) => shotId === selectedShotId);

  function apply(op: EdlEditOp) {
    setHistory((previous) => {
      const ops = [...previous.ops.slice(0, previous.cursor), op];
      try {
        applyEdlOperations({ ...source, ops });
        return { ...previous, ops, cursor: ops.length, error: undefined };
      } catch (error) {
        return { ...previous, error: error instanceof Error ? error.message : "Thao tác không hợp lệ." };
      }
    });
    setMessage(null);
  }

  function upload(form: FormData, shotId: string) {
    startTransition(async () => {
      const result = await uploadManualEdlImage(videoId, source.assetId, form);
      if ("error" in result) setMessage(result.error ?? "Không tải được ảnh.");
      else if (result.replacement) apply({ type: "replaceImage", shotId, source: result.replacement });
    });
  }

  const adoptAssistantDraft = useCallback((ops: EdlEditOp[]) => {
    setHistory((previous) => {
      // Reapply only local operations after the draft the assistant used.
      const baselineLength = persistedOps.length;
      if (previous.cursor < baselineLength ||
        !matchesPersistedDraft({ ...previous, cursor: baselineLength }, persistedOps)) {
        return { ...previous, assistantConflict: true };
      }
      const rebased = [...ops, ...previous.ops.slice(baselineLength)];
      const cursor = ops.length + previous.cursor - baselineLength;
      try {
        applyEdlOperations({ ...source, ops: rebased.slice(0, cursor) });
        return { ops: rebased, cursor };
      } catch {
        return { ...previous, assistantConflict: true };
      }
    });
    setPersistedOps(ops);
  }, [persistedOps, source]);
  const assistantEditor = useMemo(() => ({
    seekToAbsolute: (time: number) => { setSourcePreview(undefined); seekToAbsolute(time); },
    draftDirty, adoptAssistantDraft, persistedOps, editorBusy: pending, setAssistantPending,
  }), [seekToAbsolute, draftDirty, adoptAssistantDraft, persistedOps, pending]);

  return (
    <div className="film-desk">
      <EditorToolRail onInspector={setInspector} />
      <div className="film-panels">
        <EditorMediaBin media={media} selected={sourcePreview?.name} onShowExport={() => setSourcePreview(undefined)}
          catalog={{ shots: source.shots, selected: selectedShotId, onSelect: shot => {
            selectShot(shot.id);
            setSourcePreview(undefined);
            seekTo(shot.start);
          } }} onPreview={item => { preview.current?.pause(); setSourcePreview(item); }} />
        <section aria-label="Xem bản xuất" className="film-panel order-first space-y-2 md:order-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{sourcePreview ? "Tệp đính kèm của video" : "Bản xuất đã dựng"}</h2>
            <span className="font-mono text-xs text-muted">{formatPlayhead(previewTime)} / {formatPlayhead(source.seconds + source.bodyOffset)}</span>
          </div>
          {sourcePreview && <EditorImagePreview image={sourcePreview} />}
          <video hidden={Boolean(sourcePreview)} ref={preview} controls preload="metadata" src={url}
            onLoadedMetadata={() => { if (navigationStart !== undefined) seekTo(navigationStart); }}
            onTimeUpdate={(event) => setPreviewTime(event.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
            className="film-player" />
          <div className="flex flex-wrap items-center gap-3">
            {sourcePreview && <button type="button" className="btn-secondary" onClick={() => setSourcePreview(undefined)}>Trở lại video</button>}
            <button type="button" className="btn-secondary" onClick={() => { setSourcePreview(undefined); void togglePlayback(); }}>{playing ? "Tạm dừng" : "Phát"}</button>
            <button type="button" className="text-sm text-muted underline" onClick={() => { setSourcePreview(undefined); seekTo(0); }}>Đến đầu thân phim</button>
          </div>
          <p className="text-xs text-muted">Các chỉnh sửa nháp xuất hiện trong timeline. Khung xem phát bản đã dựng.</p>
        </section>
        <div id="editor-properties" tabIndex={-1} className="min-w-0 space-y-3 md:col-span-2 lg:col-span-1 lg:max-h-[24rem] lg:overflow-y-auto lg:overscroll-contain xl:max-h-[28rem]">
        <EditorInspector source={source} draft={draft} selectedShot={selectedShot} selectedStyle={selectedStyle}
          inspector={inspector} setInspector={setInspector} apply={apply} upload={canRender && !pending ? upload : undefined} />
        {assistant && <AiEditingContext.Provider value={assistantEditor}>
          {assistant}
        </AiEditingContext.Provider>}
        </div>
      </div>
      <TimelineBoard source={source} draft={draft} url={url} playhead={playhead} selectedShotId={selectedShotId}
        onSeek={time => { setSourcePreview(undefined); seekTo(time); }} onShot={selectShot}
        onAudio={() => setInspector("audio")} />
      <footer><EditorActions videoId={videoId} assetId={source.assetId} history={history} setHistory={setHistory}
        canRender={canRender} canPublish={canPublish} pending={pending} assistantPending={assistantPending} startTransition={startTransition} setMessage={setMessage} onPersisted={setPersistedOps} persistedOps={persistedOps} /></footer>
      {history.assistantConflict && (
        <div className="space-y-2">
          <p role="alert" className="text-sm">Chỉnh sửa trên timeline xung đột với đề xuất đã lưu.</p>
          <button type="button" className="btn-secondary" onClick={() => {
            setHistory({ ops: [...persistedOps], cursor: persistedOps.length });
            setMessage(null);
          }}>Bỏ chỉnh sửa trên máy và mở nháp đã lưu</button>
        </div>
      )}
      {(history.error || message) && <p role="status" className="text-sm">{history.error || message}</p>}
    </div>
  );
}
