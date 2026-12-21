"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PLAY_FAILED_MESSAGE } from "./constants/workbench.constant";
import type { LaneItem } from "./lane-layout";
import { clampSeek, isAudioSegmentFinished, isClockDue, nextFollow } from "./playback-clock";

/** Nguồn media, đoạn đang chọn và nơi nhận thay đổi đoạn khi phát. */
export interface WorkbenchPlaybackInput {
  /** Tổng thời lượng, giây. */
  duration: number;
  /** Đoạn theo thứ tự thời gian. */
  segments: readonly LaneItem[];
  /** Đoạn đang chọn, undefined khi chưa có. */
  selectedSegment: LaneItem | undefined;
  /** Có video đầy đủ để phát; không thì chỉ nghe bản thu. */
  hasVideo: boolean;
  /** Giây tua tới khi media nạp xong lần đầu. */
  initialTime: number;
  /** Pixel mỗi giây của timeline, để đặt kim. */
  scale: number;
  /** Gọi khi đang phát và kim sang đoạn khác. */
  onSegmentChange: (segmentIndex: number) => void;
}

/**
 * Chạy `onFrame` mỗi khung hình trong lúc `isActive`.
 *
 * @param isActive - Có đang phát.
 * @param onFrame - Việc làm mỗi khung hình; luôn là bản mới nhất, không phải đăng ký lại.
 */
function useAnimationFrames(isActive: boolean, onFrame: () => void) {
  const handler = useRef(onFrame);

  useEffect(() => {
    handler.current = onFrame;
  });

  useEffect(() => {
    if (!isActive) return;

    let frame = 0;
    const tick = () => {
      handler.current();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [isActive]);
}

/** Media cần bật hoặc dừng. */
interface MediaToggle {
  /** Thẻ media đang mở. */
  media: HTMLMediaElement;
  /** Đoạn đang chọn, undefined khi chưa có. */
  selectedSegment: LaneItem | undefined;
  /** Có video đầy đủ để phát. */
  hasVideo: boolean;
}

/**
 * Dừng media đang phát, hoặc phát lại; chỉ-audio phát lại từ đầu đoạn khi kim ngoài đoạn.
 *
 * @param toggle - Thẻ media, đoạn đang chọn và nguồn.
 * @returns `true` khi trình duyệt từ chối phát.
 */
async function toggleMedia({ media, selectedSegment, hasVideo }: MediaToggle): Promise<boolean> {
  if (!media.paused) {
    media.pause();

    return false;
  }
  const isOutsideSegment = selectedSegment !== undefined && (media.currentTime < selectedSegment.start || media.currentTime >= selectedSegment.end);
  if (!hasVideo && isOutsideSegment) media.currentTime = selectedSegment.start;

  try {
    await media.play();
  } catch {
    return true;
  }

  return false;
}

/**
 * Một thẻ media với đồng hồ độc lập với lựa chọn.
 *
 * @remarks
 * Khi phát, mỗi khung hình chỉ ghi `transform` của kim và cập nhật đồng hồ tối đa 4 lần mỗi giây; `onSegmentChange` chỉ gọi khi chỉ số đoạn đổi.
 * `seek` trước khi media nạp xong được nhớ và áp ở `loadedmetadata`.
 *
 * @param input - Nguồn media, đoạn đang chọn và nơi nhận thay đổi đoạn.
 * @returns Ref của thẻ media và của kim, đồng hồ, trạng thái phát, lời báo lỗi, `seek`, `togglePlay` và các sự kiện media.
 */
export function useWorkbenchPlayback({ duration, segments, selectedSegment, hasVideo, initialTime, scale, onSegmentChange }: WorkbenchPlaybackInput) {
  const mediaRef = useRef<HTMLMediaElement>(null);
  const needleRef = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(initialTime);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const pendingSeek = useRef<number | null>(initialTime);
  const lastClockAt = useRef(0);
  const selectedIndex = selectedSegment?.index;
  const followed = useRef<number | undefined>(selectedIndex);

  useEffect(() => {
    followed.current = selectedIndex;
  }, [selectedIndex]);

  useEffect(() => {
    if (needleRef.current) needleRef.current.style.transform = `translateX(${time * scale}px)`;
  }, [time, scale]);

  useAnimationFrames(playing, () => {
    const media = mediaRef.current;
    if (!media) return;

    const position = media.currentTime;
    const nowMs = performance.now();

    if (needleRef.current) needleRef.current.style.transform = `translateX(${position * scale}px)`;
    if (isClockDue({ lastMs: lastClockAt.current, nowMs })) {
      lastClockAt.current = nowMs;
      setTime(position);
    }
    if (isAudioSegmentFinished({ hasVideo, segment: selectedSegment, currentTime: position, paused: media.paused })) media.pause();

    const next = nextFollow({ previousIndex: followed.current, time: position, segments, playing: true });
    if (next === undefined) return;

    followed.current = next;
    onSegmentChange(next);
  });

  const seek = useCallback((value: number) => {
    const target = clampSeek({ time: value, duration });
    setTime(target);
    const media = mediaRef.current;
    const isMediaReady = media !== null && media.readyState > 0;
    if (isMediaReady) {
      media.currentTime = target;
      pendingSeek.current = null;

      return;
    }
    pendingSeek.current = target;
  }, [duration]);

  const togglePlay = useCallback(async () => {
    const media = mediaRef.current;
    if (!media) return;

    const isRejected = await toggleMedia({ media, selectedSegment, hasVideo });
    if (isRejected) setMessage(PLAY_FAILED_MESSAGE);
  }, [hasVideo, selectedSegment]);

  const mediaEvents = {
    onLoadedMetadata: () => {
      const media = mediaRef.current;
      const target = pendingSeek.current;
      if (!media || target === null) return;

      media.currentTime = target;
      pendingSeek.current = null;
    },
    onPlay: () => {
      setMessage("");
      setPlaying(true);
    },
    onPause: () => setPlaying(false),
    onTimeUpdate: () => {
      const media = mediaRef.current;
      if (media && media.paused) setTime(media.currentTime);
    },
  };

  return { mediaRef, needleRef, time, playing, message, seek, togglePlay, mediaEvents };
}
