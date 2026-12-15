import { useEffect, useRef, useState } from "react";
import type { RadioEditorModel, RadioEditorSegment } from "@/lib/radio-editor/types";

/** Mốc chọn trên URL và nguồn media của video. */
interface PlaybackSelection {
  /** Dữ liệu preview đang mở. */
  model: RadioEditorModel;
  /** Giới hạn nghe khi chỉ có bản thu. */
  segment?: RadioEditorSegment;
  /** Tua tới đây khi đổi đoạn hoặc câu. */
  initialTime: number;
  /** Phân biệt lần tua giữa các lựa chọn trên URL. */
  selectionKey: string;
  /** Hiển thị lỗi của trình phát ngay trong workspace. */
  setMessage: (message: string) => void;
}

/** Đồng bộ đồng hồ trình phát với lựa chọn mà người dùng có thể quay lại bằng Back. */
export function useRadioPlayback({ model, segment, initialTime, selectionKey, setMessage }: PlaybackSelection) {
  const [position, setPosition] = useState({ key: selectionKey, time: initialTime });
  const time = position.key === selectionKey ? position.time : initialTime;
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const player = video.current ?? audio.current;
    if (player && player.readyState > 0) player.currentTime = initialTime;
  }, [initialTime, selectionKey]);
  function seek(value: number) {
    const target = Math.min(Math.max(0, value), model.duration);
    setPosition({ key: selectionKey, time: target });
    const media = video.current ?? audio.current;
    if (media && media.readyState > 0) media.currentTime = target;
  }
  async function togglePlay() {
    const media = video.current ?? audio.current;
    if (!media) return;

    if (!media.paused) {
      media.pause();
      return;
    }
    const restartSegment = !model.videoUrl && segment && (media.currentTime < segment.start || media.currentTime >= segment.end);
    if (restartSegment) media.currentTime = segment.start;

    try {
      await media.play();
    } catch {
      setMessage("Chưa phát được nguồn media. Hãy kiểm tra kết nối và thử lại.");
    }
  }
  const mediaEvents = {
    onLoadedMetadata: () => seek(initialTime),
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onTimeUpdate: () => {
      const media = video.current ?? audio.current;
      if (!media) return;

      const finishedAudioSegment = !model.videoUrl && segment && media.currentTime >= segment.end && !media.paused;
      if (finishedAudioSegment) media.pause();
      setPosition({ key: selectionKey, time: media.currentTime });
    },
  };

  return { video, audio, time, playing, seek, togglePlay, mediaEvents };
}
