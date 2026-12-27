"use client";

import { Check, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { StripState } from "../timeline/enums/StripState.enum";
import { PROGRESS_COPY } from "./constants/render-progress.constant";
import { RenderPhase } from "./enums/RenderPhase.enum";
import { imageCaption, startPlayback } from "./media-state";
import { positionText } from "./render-progress-format";
import type { ProgressImage, ProgressStep, RenderProgressView } from "./render-progress-view";

const ICON_SIZE = 14;

/** Dữ liệu chương của cột trái. */
export interface ProgressResources {
  /** Đường mở chương. */
  chapterHref: string;
  /** Số từ kịch bản. */
  scriptWords: number;
  /** Đường nghe bản thu giọng, null khi chưa có. */
  narrationUrl: string | null;
}

function Narration({ url, seconds }: Readonly<{ url: string; seconds: number | null }>) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      void startPlayback(audio).then((started) => setHasFailed(!started));

      return;
    }
    audio.pause();
  };

  return (
    <section className="wbp-block">
      <div className="wbp-block-head"><h2>Giọng người kể</h2>{seconds !== null && <span>{positionText(seconds)}</span>}</div>
      <audio ref={audioRef} src={url} preload="none" onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} onEnded={() => setIsPlaying(false)}><track kind="captions" /></audio>
      <button type="button" className="wb-btn" onClick={toggle}>
        {isPlaying ? <Pause size={ICON_SIZE} aria-hidden="true" /> : <Play size={ICON_SIZE} aria-hidden="true" />}
        {isPlaying ? PROGRESS_COPY.stopListening : PROGRESS_COPY.listen}
      </button>
      {hasFailed && <p className="wbp-idle" role="alert">{PROGRESS_COPY.listenFailed}</p>}
    </section>
  );
}

function Shot({ image }: Readonly<{ image: ProgressImage }>) {
  const [isBroken, setIsBroken] = useState(false);
  const attach = useCallback((picture: HTMLImageElement | null) => {
    const failedBeforeHydration = picture !== null && picture.complete && picture.naturalWidth === 0;
    if (failedBeforeHydration) setIsBroken(true);
  }, []);
  const caption = imageCaption({ isDrawn: image.url !== null, isBroken });
  const placeholder = isBroken ? PROGRESS_COPY.brokenImage : PROGRESS_COPY.waitingImage;
  const shows = image.url !== null && !isBroken;

  return (
    <figure className="wbp-shot">
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh release đi qua route file, không qua bộ tối ưu */}
      {shows ? <img ref={attach} src={image.url ?? undefined} alt={image.label} onError={() => setIsBroken(true)} /> : <div className="wbp-shot-wait">{placeholder}</div>}
      <figcaption><b>{image.label}</b>{caption && !isBroken && <span>{caption}</span>}</figcaption>
    </figure>
  );
}

/**
 * Cột trái: ảnh đã vẽ, kịch bản và giọng người kể.
 *
 * @param props - View tiến độ và dữ liệu chương.
 * @returns Cột tài nguyên.
 */
export function ProgressResourcesPane({ view, chapterHref, scriptWords, narrationUrl }: Readonly<ProgressResources & { view: RenderProgressView }>) {
  const drawn = view.images.filter((image) => image.url !== null).length;
  const isFirstDrawing = view.phase === RenderPhase.Waiting && drawn === 0;
  const showsImages = view.images.length > 0 && !isFirstDrawing;

  return (
    <aside className="wb-pane wbp-left">
      {showsImages && (
        <section className="wbp-block">
          <div className="wbp-block-head"><h2>Ảnh đã vẽ</h2><span>{`${drawn}/${view.images.length}`}</span></div>
          {view.images.map((image) => <Shot key={`${image.key}-${image.url}`} image={image} />)}
        </section>
      )}
      <section className="wbp-block">
        <div className="wbp-block-head"><h2>Kịch bản</h2>{scriptWords > 0 && <span>{`${scriptWords.toLocaleString("vi-VN")} từ`}</span>}</div>
        <p className="wbp-muted">{PROGRESS_COPY.scriptDone}</p>
        <Link href={chapterHref} className="wb-btn">{PROGRESS_COPY.openChapter}</Link>
      </section>
      {narrationUrl && <Narration url={narrationUrl} seconds={view.narrationSeconds} />}
    </aside>
  );
}

function stepClass({ step, tone }: { step: ProgressStep; tone: string }): string {
  const modifier = step.state === StripState.Run ? `wbp-now wb-${tone}` : `wbp-step-${step.state}`;
  const className = `wbp-step ${modifier}`;

  return className;
}

/**
 * Cột phải: sáu bước kèm thời gian đo được và việc máy vừa làm.
 *
 * @param props - View tiến độ.
 * @returns Cột các bước.
 */
export function ProgressStepsPane({ view }: Readonly<{ view: RenderProgressView }>) {
  return (
    <aside className="wb-pane wbp-right">
      <section className="wbp-block">
        <div className="wbp-block-head"><h2>Các bước</h2><span>Thời gian</span></div>
        <ol className="wbp-steps">
          {view.steps.map((step) => (
            <li key={step.label} className={stepClass({ step, tone: view.tone })}>
              <span className="wbp-mark" aria-hidden="true">
                {step.state === StripState.Done && <Check size={ICON_SIZE} />}
                {step.state === StripState.Error && "!"}
              </span>
              <span><b>{step.label}</b>{step.note && <span className="wbp-note">{step.note}</span>}</span>
              <span className="wbp-du">{step.durationText}</span>
            </li>
          ))}
        </ol>
      </section>
      {view.log.length > 0 && (
        <section className="wbp-block">
          <div className="wbp-block-head"><h2>Máy vừa làm</h2></div>
          <ol className="wbp-log">
            {view.log.map((entry, position) => <li key={`${position}-${entry.text}`}><time>{entry.at}</time><span>{entry.text}</span></li>)}
          </ol>
        </section>
      )}
    </aside>
  );
}
