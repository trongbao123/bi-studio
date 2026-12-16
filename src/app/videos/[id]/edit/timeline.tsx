"use client";

import { SCENE_MOTION_LABEL } from "@/lib/radio-editor/constants/scene-label.constant";
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Captions, Film, Mic2, Music2, ZoomIn } from "lucide-react";
import { defaultTimelineScale, mediaClock, visibleCues } from "@/lib/radio-editor/timeline";
import type { RadioEditorModel } from "@/lib/radio-editor/types";
import { SCENE_LABELS } from "@/app/studio/assets/radio-scenes";

/** Các mức thu phóng quy đổi từ giây sang pixel. */
const PIXELS_PER_SECOND = [3, 6, 12, 24];
/** Khoảng cách mục tiêu giữa hai mốc thời gian, tính bằng pixel. */
const RULER_SPACING = 100;
/** Thứ tự làn trùng với nhãn cố định khi cuộn ngang. */
const TRACKS = [
  [Captions, "Lời"],
  [Film, "Nền"],
  [Music2, "Nhạc"],
  [Mic2, "Giọng"],
] as const;

/** Các lớp có trong bản dựng Chuyện đời. */
const LIFE_TRACKS = [[Captions, "Lời"], [Film, "Cảnh"], [Camera, "Máy quay"], [Music2, "Tiếng động"], [Mic2, "Giọng"]] as const;
/** Nhãn khi giữ máy quay của bản xuất. */
const ORIGINAL_CAMERA_LABEL = "Theo bản dựng";

/** Dữ liệu các làn và điều khiển vị trí phát. */
interface TimelineProps {
  /** Bản dựng và dữ liệu kho đã lọc cho Studio. */
  model: RadioEditorModel;
  /** Vị trí kim tính theo giây từ đầu bản dựng. */
  time: number;
  /** Chỉ số đoạn đang chọn. */
  selected: number;
  /** Chỉ số câu được tô sáng trên timeline. */
  cueIndex?: number;
  /** Chọn đoạn và câu theo vị trí nguồn. */
  onSelect: (segment: number, cue?: number) => void;
  /** Tua tới thời điểm trên trục giây toàn video. */
  onSeek: (time: number) => void;
}

/** Đồng bộ cửa sổ cuộn và mức zoom người dùng đã chọn. */
function useTimelineViewport(model: RadioEditorModel, time: number) {
  const viewport = useRef<HTMLDivElement>(null);
  const [selectedScale, setScale] = useState<number | null>(null);
  const [mobile, setMobile] = useState(false);
  const { cues, lifeScenes } = model;
  const initialScale = useMemo(() => {
    const scale = defaultTimelineScale(cues, mobile);
    const largestPreset = Math.max(...PIXELS_PER_SECOND);

    return lifeScenes ? Math.min(largestPreset, scale) : scale;
  }, [cues, mobile, lifeScenes]);
  const scale = selectedScale ?? initialScale;
  const scales = PIXELS_PER_SECOND.includes(initialScale) ? PIXELS_PER_SECOND : [...PIXELS_PER_SECOND, initialScale];
  const [windowSize, setWindowSize] = useState({ left: 0, width: 800 });
  useEffect(() => {
    const node = viewport.current;
    if (!node) return;

    const measure = () => {
      setWindowSize({ left: node.scrollLeft, width: node.clientWidth });
      setMobile(window.matchMedia("(max-width: 850px)").matches);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener("scroll", measure, { passive: true });

    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, []);

  useEffect(() => {
    const node = viewport.current;
    if (!node) return;

    const x = time * scale;
    if (x < node.scrollLeft || x >= node.scrollLeft + node.clientWidth) {
      const leadingEdge = x - node.clientWidth / 4;
      node.scrollLeft = Math.max(0, leadingEdge);
    }
  }, [time, scale]);

  return { viewport, windowSize, scale, scales, setScale };
}

/** Tất cả làn dùng chung hệ toạ độ theo giây, kể cả khi cuộn và đổi zoom. */
export function RadioTimeline({ model, time, selected, cueIndex, onSelect, onSeek }: TimelineProps) {
  const { viewport, windowSize, scale, scales, setScale } = useTimelineViewport(model, time);
  const start = windowSize.left / scale;
  const end = (windowSize.left + windowSize.width) / scale;
  const cues = visibleCues({ cues: model.cues, start, end });
  const idealSteps = RULER_SPACING / scale / 5;
  const snapInterval = Math.ceil(idealSteps) * 5;
  const interval = Math.max(5, snapInterval);
  const ticks = [];
  for (let t = Math.floor(start / interval) * interval; t <= Math.min(end, model.duration); t += interval)
    ticks.push(t);

  return (
    <section className="ve-timeline" aria-label="Timeline">
      <header className="ve-section-head">
        <h2>Timeline</h2>
        <label className="ve-zoom">
          <ZoomIn size={15} /> Thu phóng{" "}
          <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
            {scales.map((value) => (
              <option key={value} value={value}>
                {value / 6}×
              </option>
            ))}
          </select>
        </label>
      </header>
      <div className="ve-tracks">
        <div className="ve-track-labels">
          <div aria-hidden="true" />
          {(model.lifeScenes ? LIFE_TRACKS : TRACKS).map(([Icon, label]) => (
            <div key={label}>
              <Icon size={14} />
              {label}
            </div>
          ))}
        </div>
        <div className="ve-scroll" ref={viewport}>
          <div className="ve-canvas" style={{ width: Math.max(windowSize.width, model.duration * scale) }}>
            <div
              className="ve-ruler"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const relativeX = e.clientX - e.currentTarget.getBoundingClientRect().left;
                onSeek(relativeX / scale);
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;

                const relativeX = e.clientX - e.currentTarget.getBoundingClientRect().left;
                onSeek(relativeX / scale);
              }}
            >
              {ticks.map((t) => (
                <span key={t} style={{ left: t * scale }}>
                  {mediaClock(t)}
                </span>
              ))}
            </div>
            <div className="ve-track captions">
              {cues.map((c) => (
                <button
                  key={c.index}
                  data-cue={c.index}
                  aria-pressed={cueIndex === c.index}
                  title={c.text}
                  onClick={() => onSelect(c.segmentIndex, c.index)}
                  style={{ left: c.start * scale, width: (c.end - c.start) * scale }}
                >
                  {c.text}
                </button>
              ))}
            </div>
            <div className="ve-track scenes">
              {model.segments.map((s) => (
                <button
                  key={s.index}
                  aria-pressed={selected === s.index}
                  onClick={() => onSelect(s.index)}
                  style={{ left: s.start * scale, width: (s.end - s.start) * scale }}
                >
                  {s.posterUrl && <img alt="" src={s.posterUrl} loading="lazy" />}
                  {String(s.index + 1).padStart(2, "0")} · {model.lifeScenes ? s.firstLine : SCENE_LABELS[s.scene]}
                </button>
              ))}
            </div>
            {model.lifeScenes && <div className="ve-track scenes">{model.segments.map(s => <button key={s.index} onClick={() => onSelect(s.index)} style={{left: s.start * scale, width: (s.end-s.start)*scale}}>{s.camera ? SCENE_MOTION_LABEL[s.camera.motion] : ORIGINAL_CAMERA_LABEL}</button>)}</div>}
            <div className="ve-track music">
              {model.effects?.map((effect, index) => <span key={index} style={{position: "absolute", left: effect.at * scale, width: effect.duration * scale}} title={effect.type}>{effect.type}</span>)}
              <span>{model.music.join(" · ") || (!model.effects?.length && "Chưa có thông tin âm thanh")}</span>
            </div>
            <div className="ve-track voice">
              <span>{model.audioUrl || model.videoUrl ? "Giọng người kể" : "Chưa có bản thu"}</span>
            </div>
            <div aria-hidden="true" className="ve-needle" style={{ left: time * scale }} />
          </div>
        </div>
      </div>
    </section>
  );
}
