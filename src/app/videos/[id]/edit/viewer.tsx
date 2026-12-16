import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";
import type { RadioInspectorTab } from "./inspector";
import { Film, Pause, Play, Radio, SkipBack, SkipForward } from "lucide-react";
import { SCENE_LABELS } from "@/app/studio/assets/radio-scenes";
import { mediaClock } from "@/lib/radio-editor/timeline";
import type { RadioEditorModel, RadioEditorSegment } from "@/lib/radio-editor/types";
import type { useRadioPlayback } from "./use-radio-playback";

/** Nguồn và đoạn đang chọn trên URL. */
interface ViewerSelection {
  /** Dữ liệu media của bản nháp. */
  model: RadioEditorModel;
  /** Đoạn đang chọn hoặc chưa có mốc dựng. */
  segment?: RadioEditorSegment;
  /** Điều hướng tới đầu đoạn. */
  select: (index: number) => void;
}

/** Mỗi thẻ phản ánh lựa chọn nền và yêu cầu đọc lại của bản nháp. */
export function SegmentList({ model, segment, select }: ViewerSelection) {
  return (
    <aside className="ve-segments">
      <div className="ve-section-head">
        <h2>{model.lifeScenes ? "Các cảnh" : "Các đoạn"}</h2>
        <span>{model.segments.length} đoạn</span>
      </div>
      {model.lifeScenes && <div className="ve-scene-tools">
        {["Lên", "Xuống", "Nhân bản", "Thêm", "Xoá"].map(label => <button disabled key={label}>{label}</button>)}
        <small>Thứ tự và số cảnh cố định theo mốc của bản thu.</small>
      </div>}
      <div className="ve-list">
        {model.segments.map((s) => (
          <button
            className="ve-card"
            key={s.index}
            onClick={() => select(s.index)}
            aria-pressed={s.index === segment?.index}
          >
            <span className="ve-thumb">
              {s.posterUrl ? <img src={s.posterUrl} alt="" loading="lazy" /> : <Film size={22} />}
              <em>{String(s.index + 1).padStart(2, "0")}</em>
            </span>
            <span>
              <strong>{model.lifeScenes ? `Cảnh ${s.index + 1}` : SCENE_LABELS[s.scene]}</strong>
              <span className="ve-line">{s.firstLine}</span>
              <small>
                {mediaClock(s.end - s.start)}
                {model.lifeScenes && s.index === 0 && " · Mở đầu"}
                {s.sceneLabel && ` · ${s.sceneLabel}`}
                {s.needsTts && " · Cần đọc lại"}
              </small>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}

/** Player dùng chung đồng hồ với timeline bên dưới. */
interface PreviewProps extends ViewerSelection {
  /** Công cụ đang chọn. */
  tab: RadioInspectorTab;
  /** Mở bảng thuộc tính tương ứng. */
  onTab: (tab: RadioInspectorTab) => void;
  /** Điều khiển media HTML và trạng thái đồng hồ. */
  playback: ReturnType<typeof useRadioPlayback>;
}

/** Phát asset dài hoặc đồng bộ bản thu với poster khi chưa có video. */
export function RadioPreview({ model, segment, select, playback, tab, onTab }: PreviewProps) {
  const { video, audio, time, playing, seek, togglePlay, mediaEvents } = playback;
  const activeIndex = model.segments.findIndex((item) => item.index === segment?.index);

  return (
    <section className="ve-preview">
      <div className="ve-section-head">
        <h2>
          <Radio size={17} /> Màn hình xem trước
        </h2>
        <span>16:9</span>
      </div>
      <div className="ve-stage">
        {model.videoUrl ? (
          <video
            ref={video}
            playsInline
            preload="metadata"
            poster={segment?.posterUrl ?? undefined}
            src={model.videoUrl}
            {...mediaEvents}
          />
        ) : (
          <>
            {segment?.posterUrl && <img src={segment.posterUrl} alt="Poster đoạn đang chọn" />}
            {model.audioUrl && <audio ref={audio} src={model.audioUrl} preload="metadata" {...mediaEvents} />}
            {!segment?.posterUrl && <span className="ve-empty">Chưa có hình xem trước</span>}
          </>
        )}
      </div>
      {model.lifeScenes && <div className="ve-tool-select" aria-label="Công cụ">
        <button aria-pressed={tab !== RadioEditKind.Camera} onClick={() => onTab(RadioEditKind.Caption)}>Chọn</button>
        <button aria-pressed={tab === RadioEditKind.Camera} onClick={() => onTab(RadioEditKind.Camera)}>Máy quay</button>
      </div>}
      <div className="ve-player">
        <span>
          {mediaClock(time)} <small>/ {mediaClock(model.duration)}</small>
        </span>
        <div>
          <button
            aria-label="Đoạn trước"
            disabled={activeIndex <= 0}
            onClick={() => select(model.segments[activeIndex - 1].index)}
          >
            <SkipBack size={17} />
          </button>
          <button
            className="ve-play"
            aria-label={playing ? "Tạm dừng" : "Phát"}
            disabled={!model.videoUrl && !model.audioUrl}
            onClick={togglePlay}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button
            aria-label="Đoạn sau"
            disabled={activeIndex + 1 >= model.segments.length}
            onClick={() => select(model.segments[activeIndex + 1].index)}
          >
            <SkipForward size={17} />
          </button>
        </div>
        <small>Đoạn {segment ? segment.index + 1 : "—"}</small>
      </div>
      <input
        className="ve-seek"
        aria-label="Vị trí phát"
        type="range"
        min="0"
        max={model.duration}
        step="0.1"
        value={time}
        onChange={(e) => seek(Number(e.target.value))}
      />
    </section>
  );
}
