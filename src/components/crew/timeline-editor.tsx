"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { publishManualEdl, queueManualEdlRender, saveEdlDraft, uploadManualEdlImage } from "@/app/studio/edit/actions";
import { CHANNEL_STYLE, SFX_TYPES } from "@/lib/crew/channel-style";
import { applyEdlOperations, MAX_IMAGE_NOTE_LENGTH, type EdlEditOp } from "@/lib/crew/edl-edit";
import type { ManualSource } from "@/lib/crew/edl-draft";

const PERCENT_SCALE = 100;
const TIME_STEP_SECONDS = 0.1;
const MUSIC_GAIN_STEP = 0.05;

type TimelineEditorProps = {
  videoId: number;
  url: string;
  source: ManualSource;
  savedOps: EdlEditOp[];
  canRender: boolean;
  canPublish: boolean;
};

type EditHistory = { ops: EdlEditOp[]; cursor: number; error?: string };
type Segment = { key: string; start: number; end: number; label: string };
type TrackProps = {
  label: string;
  segments: Segment[];
  seconds: number;
  onSelect: (segment: Segment) => void;
};

function TimelineTrack({ label, segments, seconds, onSelect }: TrackProps) {
  return (
    <div className="grid grid-cols-[5rem_1fr] items-center gap-2 border-b border-white/10 py-1">
      <span className="text-xs text-muted">{label}</span>
      <div className="relative h-8 overflow-hidden rounded bg-white/5">
        {segments.map((segment) => (
          <button key={segment.key} type="button" title={segment.label}
            aria-label={`${segment.label}, ${segment.start.toFixed(1)} giây`}
            onClick={() => onSelect(segment)}
            className="absolute inset-y-0 truncate rounded border border-white/15 bg-white/10 px-1 text-left text-xs hover:z-10 hover:bg-white/25 focus-visible:z-10"
            style={{ left: `${segment.start / seconds * PERCENT_SCALE}%`, width: `${(segment.end - segment.start) / seconds * PERCENT_SCALE}%`, minWidth: 4 }}
          >{segment.label}</button>
        ))}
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

/** Bám mốc của bản xuất gốc khi xem trước và chỉ ghi thao tác khi người dùng lưu. */
export function TimelineEditor({ videoId, url, source, savedOps, canRender, canPublish }: TimelineEditorProps) {
  const preview = useRef<HTMLVideoElement>(null);
  const [history, setHistory] = useState<EditHistory>({ ops: savedOps, cursor: savedOps.length });
  const [selected, setSelected] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const draft = useMemo(() => applyEdlOperations({ ...source, ops: history.ops.slice(0, history.cursor) }), [source, history]);
  const selectedShotId = selected ?? source.shots[0]?.id;
  const selectedShot = source.shots.find(({ id }) => id === selectedShotId);
  const selectedStyle = draft.edl.shots.find(({ shotId }) => shotId === selectedShotId);

  function apply(op: EdlEditOp) {
    setHistory((previous) => {
      const ops = [...previous.ops.slice(0, previous.cursor), op];
      try {
        applyEdlOperations({ ...source, ops });
        return { ops, cursor: ops.length };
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

  function seek(segment: Segment) {
    if (preview.current) preview.current.currentTime = segment.start + source.bodyOffset;
  }

  const imageSegments = source.shots.map(({ id, start, end, kind }) => ({ key: id, start, end, label: kind ?? "Hình minh họa" }));
  const musicSegments = draft.edl.music.map((music, index) => ({ key: String(index), start: music.from, end: music.to, label: music.mood }));
  const sfxSegments = draft.edl.sfx.map((event, index) => ({ key: String(index), start: event.at, end: event.at + event.duration, label: event.type }));
  const narration = source.cues.map((cue, index) => ({ key: String(index), start: cue.start, end: cue.end, label: cue.text }));

  return (
    <div className="space-y-4">
      <video ref={preview} controls preload="metadata" src={url} className="aspect-video w-full rounded-lg bg-black" />
      <div className="max-w-full overflow-x-auto rounded border border-white/10 p-2">
        <div className="min-w-[720px]">
          <TimelineTrack label="Hình" segments={imageSegments} seconds={source.seconds} onSelect={(segment) => { setSelected(segment.key); seek(segment); }} />
          <TimelineTrack label="Nhạc" segments={musicSegments} seconds={source.seconds} onSelect={seek} />
          <TimelineTrack label="SFX" segments={sfxSegments} seconds={source.seconds} onSelect={seek} />
          <TimelineTrack label="Phụ đề" segments={narration} seconds={source.seconds} onSelect={seek} />
          <TimelineTrack label="Lời kể" segments={narration} seconds={source.seconds} onSelect={seek} />
        </div>
      </div>
      {selectedShot && selectedStyle && <ShotTools shot={selectedShot} style={selectedStyle} source={source} apply={apply} upload={canRender && !pending ? upload : undefined} />}
      {draft.edl.coldOpen.seconds > 0 && (
        <form className="flex flex-wrap items-end gap-2" action={(form) => apply({ type: "setColdOpen", shotIds: form.getAll("shot").map(String) })}>
          <label className="grid gap-1 text-xs">Cảnh mở đầu ({draft.edl.coldOpen.seconds.toFixed(1)}s)
            <select multiple className="input" name="shot" defaultValue={draft.edl.coldOpen.shotIds} size={3}>
              {source.shots.map((shot) => <option key={shot.id} value={shot.id}>{shot.id} · {shot.start.toFixed(1)}s</option>)}
            </select>
          </label>
          <button type="submit" className="btn-secondary">Áp dụng mở đầu</button>
        </form>
      )}
      <AudioTools draft={draft} source={source} apply={apply} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={history.cursor === 0} onClick={() => setHistory((prev) => ({ ...prev, cursor: prev.cursor - 1, error: undefined }))}>Hoàn tác</button>
        <button type="button" className="btn-secondary" disabled={history.cursor === history.ops.length} onClick={() => setHistory((prev) => ({ ...prev, cursor: prev.cursor + 1, error: undefined }))}>Làm lại</button>
        <button type="button" className="btn-primary" disabled={pending} onClick={() => startTransition(async () => {
          const result = await saveEdlDraft(videoId, { sourceAssetId: source.assetId, ops: history.ops.slice(0, history.cursor) });
          setMessage("error" in result ? result.error : "Đã lưu nháp.");
        })}>Lưu nháp</button>
        {canRender && <button type="button" className="btn-secondary" disabled={pending || history.cursor === 0} onClick={() => startTransition(async () => {
          const result = await queueManualEdlRender(videoId, { sourceAssetId: source.assetId, ops: history.ops.slice(0, history.cursor) });
          setMessage("error" in result ? result.error : "Đã xếp lượt dựng lại.");
        })}>Dựng lại</button>}
        {canPublish && <button type="button" className="btn-secondary" disabled={pending} onClick={() => startTransition(async () => {
          const result = await publishManualEdl(videoId);
          setMessage(result.error ?? ("ok" in result ? result.ok : undefined) ?? "Đã xếp lượt đăng.");
        })}>Đăng bản đã dựng</button>}
      </div>
      {!canRender && <p className="text-xs text-muted">Bản xuất này chỉ hỗ trợ xem và lưu nháp.</p>}
      {(history.error || message) && <p role="status" className="text-sm">{history.error || message}</p>}
    </div>
  );
}
