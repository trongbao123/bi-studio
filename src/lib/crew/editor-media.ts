type TimelineBounds = { bodyOffset: number; seconds: number };
type PreviewTimeInput = TimelineBounds & { bodyTime: number };
type BodyTimeInput = TimelineBounds & { previewTime: number };

function clampBodyTime(time: number, seconds: number): number {
  return Math.max(0, Math.min(seconds, time));
}

/** Convert a body-relative EDL position into the exported player's timestamp. */
export function previewTimeOf({ bodyTime, bodyOffset, seconds }: PreviewTimeInput): number {
  return bodyOffset + clampBodyTime(bodyTime, seconds);
}

/** Keep the body playhead at zero while the exported cold open is playing. */
export function bodyTimeOf({ previewTime, bodyOffset, seconds }: BodyTimeInput): number {
  return clampBodyTime(previewTime - bodyOffset, seconds);
}

type WaveformInput = {
  channels: readonly Float32Array[];
  startSample: number;
  endSample: number;
  bins: number;
};

/** Measure the highest absolute amplitude per bin across decoded channels. */
export function peakWaveform({ channels, startSample, endSample, bins }: WaveformInput): number[] {
  const start = Math.max(0, Math.floor(startSample));
  const end = Math.min(channels[0]?.length ?? 0, Math.ceil(endSample));
  if (start >= end || bins < 1) return [];

  const width = end - start;
  const peaks = Array<number>(Math.min(bins, width)).fill(0);
  for (const channel of channels) {
    for (let sample = start; sample < Math.min(end, channel.length); sample++) {
      const bin = Math.floor((sample - start) * peaks.length / width);
      peaks[bin] = Math.max(peaks[bin], Math.abs(channel[sample]));
    }
  }
  return peaks.map((peak) => Math.min(1, peak));
}

const MAX_WAVEFORM_BYTES = 33_554_432;
const MAX_WAVEFORM_SECONDS = 900;
const WAVEFORM_SAMPLE_RATE = 8_000;
const WAVEFORM_BINS = 160;
const AUDIO_END_TOLERANCE_SECONDS = 0.75;

async function boundedMediaBytes(assetReply: Response): Promise<ArrayBuffer> {
  if (!assetReply.ok || !assetReply.body) throw new Error("Không đọc được âm thanh từ bản xuất.");
  const reader = assetReply.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    if (Number(assetReply.headers.get("content-length")) > MAX_WAVEFORM_BYTES) {
      throw new Error("Tệp quá lớn để đo dạng sóng trên trình duyệt.");
    }
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > MAX_WAVEFORM_BYTES) throw new Error("Tệp quá lớn để đo dạng sóng trên trình duyệt.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

type ExportWaveformInput = TimelineBounds & { url: string; signal: AbortSignal };

/** Decode an opt-in, bounded copy of the actual export and measure its body audio. */
export async function readExportWaveform({ url, signal, bodyOffset, seconds }: ExportWaveformInput): Promise<number[]> {
  if (bodyOffset + seconds > MAX_WAVEFORM_SECONDS) throw new Error("Bản dựng quá dài để đo dạng sóng trên trình duyệt.");
  const bytes = await boundedMediaBytes(await fetch(url, { signal }));
  const audio = new OfflineAudioContext(1, 1, WAVEFORM_SAMPLE_RATE);
  const decoded = await audio.decodeAudioData(bytes);
  if (decoded.duration + AUDIO_END_TOLERANCE_SECONDS < bodyOffset + seconds) {
    throw new Error("Âm thanh của bản xuất không phủ đủ timeline.");
  }
  const peaks = peakWaveform({
    channels: Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i)),
    startSample: bodyOffset * decoded.sampleRate,
    endSample: (bodyOffset + seconds) * decoded.sampleRate,
    bins: WAVEFORM_BINS,
  });
  if (!peaks.length) throw new Error("Bản xuất không có mẫu âm thanh cho đoạn này.");
  return peaks;
}

const MAX_EDITOR_SCENES = 36;
const SCENE_IMAGE_NAME = /^long-img-(\d+)\.(?:jpg|jpeg|png|webp)$/i;

type SceneMediaInput = { videoId: number; assets: Readonly<Record<string, number>> };
export type EditorSceneMedia = { name: string; ordinal: number; src: string };

/** List only real registered scene images, each bound to its stored asset ID. */
export function editorSceneMedia({ videoId, assets }: SceneMediaInput): EditorSceneMedia[] {
  return Object.entries(assets).flatMap(([name, assetId]) => {
    const match = SCENE_IMAGE_NAME.exec(name);
    if (!match || !Number.isSafeInteger(assetId) || assetId < 1) return [];
    const ordinal = Number(match[1]);
    if (!Number.isSafeInteger(ordinal)) return [];
    return [{ name, ordinal, src: `/api/videos/${videoId}/${name}?v=${assetId}` }];
  }).sort((left, right) => left.ordinal - right.ordinal).slice(0, MAX_EDITOR_SCENES);
}
