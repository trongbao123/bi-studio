"use client";

import { isMotionClipScene } from "@/lib/radio-editor/scene-motion";
import { LIFE_SPEECH_RESTRICTION, MOTION_CLIP_CAPTION_WARNING } from "@/lib/radio-editor/constants/scene-label.constant";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";

import { SceneCamera } from "./scene-camera";
import { useState } from "react";
import { Captions, Check, Film, Image as ImageIcon, Sparkles } from "lucide-react";
import { SCENE_LABELS, readScene } from "@/app/studio/assets/radio-scenes";
import { mediaClock } from "@/lib/radio-editor/timeline";
import type { RadioEditorCue, RadioEditorModel, RadioEditorSegment } from "@/lib/radio-editor/types";
import type { RadioEditorChange } from "@/lib/radio-editor/storage-types";

/** Ba nhóm thuộc tính có thể chỉnh trong MVP. */
export type RadioInspectorTab = RadioEditKind.Caption | RadioEditKind.Clip | RadioEditKind.Portrait | RadioEditKind.Camera;
/** Các nhóm thuộc tính theo nội dung thay đổi. */
const TABS = [
  [RadioEditKind.Caption, "Lời", Captions],
  [RadioEditKind.Clip, "Nền", Film],
  [RadioEditKind.Portrait, "Chân dung", ImageIcon],
] as const;

/** Trạng thái hiện tại của bảng thuộc tính đoạn. */
interface InspectorProps {
  /** Bản dựng và dữ liệu kho đã lọc cho Studio. */
  model: RadioEditorModel;
  /** Đoạn đã chọn trên URL. */
  segment: RadioEditorSegment;
  /** Câu đang được chọn trong đoạn. */
  cue?: RadioEditorCue;
  /** Revision dùng để phát hiện thay đổi đồng thời. */
  revision: number;
  /** Nhóm thuộc tính đang mở. */
  tab: RadioInspectorTab;
  /** Bối cảnh đang lọc trong kho clip. */
  scene: string | null;
  /** Khoá nút ghi trong lúc server đang xử lý. */
  busy: boolean;
  /** Lời AI đề nghị và đang chờ được chấp nhận. */
  suggestion: string;
  /** Mở nhóm thuộc tính tương ứng. */
  onTab: (tab: RadioInspectorTab) => void;
  /** Lưu bối cảnh bộ lọc vào URL. */
  onFilter: (scene: string) => void;
  /** Ghi thao tác vào revision đang hiển thị. */
  onSave: (change: RadioEditorChange) => void;
  /** Chuyển đến câu theo chỉ số toàn video. */
  onCue: (index: number) => void;
}

/** Lưu phụ đề độc lập với lời cần đọc lại. */
function CaptionControls({ model, segment, cue, suggestion, busy, onSave, onCue }: InspectorProps) {
  const [mode, setMode] = useState<RadioEditKind.Speech | RadioEditKind.Caption>(RadioEditKind.Caption);
  const [caption, setCaption] = useState(cue?.text ?? "");
  const [speech, setSpeech] = useState(cue?.speechText ?? "");

  if (!cue) return <p className="ve-empty">Đoạn này chưa có phụ đề theo thời gian.</p>;

  const draft = mode === RadioEditKind.Caption ? caption : speech;
  const original = mode === RadioEditKind.Caption ? cue.text : cue.speechText;
  const next = model.cues.find((c) => c.index === cue.index + 1);
  const previous = model.cues.find((c) => c.index === cue.index - 1);

  return (
    <>
      <div className="ve-caption-nav">
        <button disabled={!previous} aria-label="Câu trước" onClick={() => previous && onCue(previous.index)}>
          ‹
        </button>
        <span>
          Câu {cue.index + 1} · {mediaClock(cue.start)}
        </span>
        <button disabled={!next} aria-label="Câu sau" onClick={() => next && onCue(next.index)}>
          ›
        </button>
      </div>
      <label>
        Chỉnh nội dung
        <select
          value={mode}
          onChange={(e) => {
            const nextMode = e.target.value === RadioEditKind.Speech ? RadioEditKind.Speech : RadioEditKind.Caption;
            setMode(nextMode);
          }}
        >
          <option value={RadioEditKind.Caption}>Phụ đề trên hình</option>
          <option disabled={model.lifeScenes} value={RadioEditKind.Speech}>Lời người kể</option>
        </select>
      </label>
      <label>
        {mode === RadioEditKind.Caption ? "Phụ đề" : "Lời đọc"}
        <textarea
          rows={4}
          value={draft}
          onChange={(e) => (mode === RadioEditKind.Caption ? setCaption(e.target.value) : setSpeech(e.target.value))}
        />
      </label>
      {model.lifeScenes && <p className="ve-hint">{LIFE_SPEECH_RESTRICTION}</p>}
      {model.lifeScenes && isMotionClipScene(segment) && mode === RadioEditKind.Caption && <p className="ve-hint">{MOTION_CLIP_CAPTION_WARNING}</p>}
      {mode === RadioEditKind.Speech && <p className="ve-hint">Khi xuất, runner sẽ đọc lại đoạn này.</p>}
      <button
        className="ve-save"
        disabled={busy || !draft.trim() || draft.trim() === original}
        onClick={() => onSave({ kind: mode, cueIndex: cue.index, text: draft.trim() })}
      >
        <Check size={15} /> Lưu câu
      </button>
      {!model.lifeScenes && suggestion && (
        <div className="ve-suggestion">
          <strong>Gợi ý lời kể</strong>
          <p>{suggestion}</p>
          <button
            disabled={busy}
            onClick={() => onSave({ kind: RadioEditKind.Speech, cueIndex: cue.index, text: suggestion })}
          >
            Chấp nhận lời gợi ý
          </button>
        </div>
      )}
    </>
  );
}

/** Xem thử nền trước khi ghi lựa chọn theo bối cảnh. */
function ClipControls({ model, segment, scene, busy, onFilter, onSave }: InspectorProps) {
  const context = readScene(scene) ?? segment.scene;
  const clips = model.clips.filter((clip) => clip.scene === context);
  const [choice, setChoice] = useState<number | null>(segment.clipId);
  const clip = clips.find((item) => item.id === choice) ?? clips[0];

  return (
    <>
      <label>
        Bối cảnh
        <select value={context} onChange={(e) => onFilter(e.target.value)}>
          {Object.entries(SCENE_LABELS).map(([key, label]) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {clip ? (
        <>
          <label>
            Clip nền
            <select value={clip.id} onChange={(e) => setChoice(Number(e.target.value))}>
              {clips.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} · {c.seconds} giây
                </option>
              ))}
            </select>
          </label>
          <video
            key={clip.id}
            controls
            playsInline
            preload="none"
            poster={clip.posterUrl}
            src={clip.previewUrl}
            aria-label="Xem thử clip nền"
          />
          <button
            className="ve-save"
            disabled={busy || clip.id === segment.clipId}
            onClick={() => onSave({ kind: RadioEditKind.Clip, clipId: clip.id })}
          >
            Dùng clip này
          </button>
        </>
      ) : (
        <p className="ve-empty">Kho chưa có clip sẵn sàng cho bối cảnh này.</p>
      )}
    </>
  );
}

/** Thuộc tính của đúng đoạn và câu được chọn trong URL. */
export function RadioInspector(props: InspectorProps) {
  const { model, segment, tab, onTab, busy, onSave } = props;
  const tabs = TABS.filter(([key]) => !model.lifeScenes || key !== RadioEditKind.Clip);

  return (
    <aside className="ve-inspector">
      <div className="ve-section-head">
        <h2>{tab === RadioEditKind.Camera ? "Máy quay" : "Thuộc tính"}</h2>
        <span>Đoạn {segment.index + 1}</span>
      </div>
      <div className="ve-tabs">
        {model.lifeScenes && <button aria-pressed={tab === RadioEditKind.Camera} onClick={() => onTab(RadioEditKind.Camera)}>Máy quay</button>}
        {tabs.map(([key, label, Icon]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => onTab(key)}>
            <Icon size={15} />
            {model.lifeScenes && key === RadioEditKind.Portrait ? "Ảnh cảnh" : label}
          </button>
        ))}
      </div>
      <div className="ve-fields">
        {tab === RadioEditKind.Camera && <SceneCamera segment={segment} busy={busy} onSave={onSave} />}
        {tab === RadioEditKind.Caption && <CaptionControls {...props} />}
        {tab === RadioEditKind.Clip && <ClipControls {...props} />}
        {tab === RadioEditKind.Portrait && (
          <>
            {model.portraits.map((p) => (
              <button
                key={p.file}
                disabled={busy || segment.portraitFile === p.file}
                onClick={() => onSave({ kind: RadioEditKind.Portrait, assetName: p.file })}
              >
                <img loading="lazy" src={p.url} alt={p.file} />
                {p.file}
              </button>
            ))}
            {!model.portraits.length && <p className="ve-empty">Chưa có chân dung đã lưu cho video này.</p>}
            {!model.lifeScenes && <button className="ve-save" disabled={busy} onClick={() => onSave({ kind: RadioEditKind.Redraw })}>
              <Sparkles size={15} /> Vẽ lại khi xuất
            </button>}
          </>
        )}
      </div>
    </aside>
  );
}
