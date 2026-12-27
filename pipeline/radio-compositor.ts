import { LIFE_LONG_CAPTION } from "./constants/life-caption.constant";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { RADIO_ENCODER, RADIO_FILTER_THREADS, RADIO_GRAPHICS, RADIO_WAVE as wave, RADIO_LAYOUT as layout } from "./constants/radio-compositor.constant";
import { duration, ffmpeg, filterPath } from "./ffmpeg";
import type { RadioBackground } from "./radio-assets";
import type { Narration } from "./render";
import { STILL_FPS } from "./still";
import { LIFE_PICTURE_FPS } from "./constants/life-caption.constant";
import { cuesForChunk, toAss, type Cue } from "./text";

/** A normalized loop with its exact encoded duration. */
type BackgroundLoop = {
  /** The encoded landscape loop. */
  file: string;
  /** Seek modulus when two sections overlap. */
  seconds: number;
};
/** Inputs for a single full-length radio export. */
type RadioVideoInput = {
  /** Working directory shared with FFmpeg. */
  dir: string;
  /** Destination for the muxed MP4. */
  out: string;
  /** Transparent, front-facing narrator PNG. */
  portrait: string;
  /** Landscape still to pan behind the narrator. */
  fallbackImage?: string;
  /** Channel name as displayed to the viewer. */
  channel: string;
  /** Dry voice and its original cue timeline. */
  narration: Narration;
  /** Ordered sections which cover the full narration. */
  backgrounds: RadioBackground[];
  /** Optional final mix, sample-aligned with the narration. */
  soundtrack?: string;
  hooks?: RadioSectionHooks;
};

/** One picture section about to be encoded, on the narration clock. */
export interface RadioSection {
  /** Position in the export, from zero. */
  index: number;
  /** Number of sections in the export. */
  total: number;
  /** Narration offset in seconds. */
  start: number;
  /** Encoded length in seconds. */
  seconds: number;
}

/** Callbacks around section encoding. */
export interface RadioSectionHooks {
  /** A section starts encoding. */
  onStart: (section: RadioSection) => void;
  /** A section was written; its file lives until `settle` resolves. */
  onDone: (section: RadioSection & { file: string }) => void;
  /** A section failed to encode. */
  onError: (section: RadioSection) => void;
  /** Resolves when nothing reads the section files anymore; must not reject. */
  settle: () => Promise<void>;
}

/** Remove ASS control characters from dynamic channel names and captions. */
function assLiteral(value: string): string {
  const literal = value.replace(/[{}\\]/g, "").replace(/\s+/gu, " ").trim();

  return literal;
}

/** Divide a narration cue into timed pages of at most two explicit lines. */
function captionPages(cue: Cue): Cue[] {
  const text = assLiteral(cue.text);
  const lines = cuesForChunk([text], cue.start, cue.end - cue.start, layout.lineChars);
  const pages: Cue[] = [];
  for (let index = 0; index < lines.length; index += layout.linesPerPage) {
    const first = lines[index];
    const second = lines[index + 1];
    const page = { start: first.start, end: second?.end ?? first.end, text: `{\\q2}${first.text}` };
    if (second) {
      page.text += `\\N${second.text}`;
    }
    pages.push(page);
  }

  return pages;
}

/** Place timed captions, station name and subscription prompt on the narration clock. */
function radioTitles({ narration, channel }: RadioVideoInput): string {
  const name = assLiteral(channel);
  const title = `${RADIO_GRAPHICS.title}${name}`;
  const overlays: Cue[] = [{ start: 0, end: narration.seconds, text: title }];
  for (let start = layout.subscribeAt; start < narration.seconds; start += layout.subscribeEvery) {
    const end = Math.min(start + layout.subscribeSeconds, narration.seconds);
    overlays.push({ start, end, text: RADIO_GRAPHICS.button }, { start, end, text: RADIO_GRAPHICS.buttonLabel });
  }
  const captions = narration.cues.flatMap(captionPages);
  const ass = toAss([...captions, ...overlays], {
    width: layout.width, height: layout.height, fontSize: layout.captionSize, marginV: layout.captionMargin,
  });

  return ass;
}

/** Inputs for one reusable, independently decodable loop. */
type LoopInput = Pick<RadioVideoInput, "out"> & {
  /** Validated local path to the selected MP4 or still. */
  source: string;
  /** True when the selected source is a downloaded video. */
  stock: boolean;
};
/** Dissolve the stock tail into the original head or pan a still through a full cycle. */
async function prepareLoop({ stock, source, out }: LoopInput): Promise<BackgroundLoop> {
  const size = `${layout.backgroundWidth}:${layout.backgroundHeight}`;
  const tone = "gblur=sigma=2,eq=brightness=-0.055:saturation=0.88,setsar=1";
  if (!stock) {
    const pan = `crop=${size}:x='(iw-ow)*(1-cos(2*PI*t/${layout.panPeriod}))/2'`;
    const fit = `scale=${layout.panWidth}:${layout.backgroundHeight}:force_original_aspect_ratio=increase`;
    await ffmpeg([...RADIO_FILTER_THREADS, "-i", source, "-vf",
      `${fit},${tone},loop=loop=-1:size=1:start=0,setpts=N/(${STILL_FPS}*TB),fps=${STILL_FPS},${pan}`,
      "-frames:v", String(layout.panPeriod * STILL_FPS), ...RADIO_ENCODER, out]);

    return { file: out, seconds: layout.panPeriod };
  }
  const sourceSeconds = Math.min(await duration(source), layout.maxLoopSeconds);
  const fadeFrames = Math.max(1, Math.floor(Math.min(layout.dissolveSeconds, sourceSeconds / layout.fadeShare) * STILL_FPS));
  const fade = fadeFrames / STILL_FPS;
  const loopFrames = Math.floor(sourceSeconds * STILL_FPS) - fadeFrames;
  const offset = (loopFrames - fadeFrames) / STILL_FPS;
  const fit = `fps=${STILL_FPS},scale=${size}:force_original_aspect_ratio=increase,crop=${size},${tone},format=yuv420p,setpts=PTS-STARTPTS`;
  const graph = `[0:v]${fit}[tail];[1:v]${fit}[head];[tail][head]xfade=duration=${fade}:offset=${offset}[loop]`;
  await ffmpeg([...RADIO_FILTER_THREADS, "-ss", String(fade), "-i", source, "-t", String(fade), "-i", source,
    "-filter_complex", graph, "-map", "[loop]", "-frames:v", String(loopFrames), ...RADIO_ENCODER, out]);

  return { file: out, seconds: loopFrames / STILL_FPS };
}

/** Loop and elapsed time at a background change. */
type PreviousSection = {
  /** The loop visible immediately before the boundary. */
  loop: BackgroundLoop;
  /** Playback time of that loop when the new section begins. */
  seconds: number;
};

/** Inputs for one sequential encoder pass. */
type SectionInput = Pick<RadioVideoInput, "out" | "portrait"> & {
  /** Loop that will remain after the dissolve. */
  loop: BackgroundLoop;
  /** Missing for the opening section. */
  previous?: PreviousSection;
  /** Global narration offset in seconds. */
  start: number;
  /** Integral frame count on the common presentation clock. */
  frames: number;
  /** Dry narration drives the visible waveform. */
  voice: string;
  /** ASS events on the original narration clock. */
  titles: string;
};

/** Composite one section with a fixed host and a waveform from the matching voice window. */
async function renderSection({ loop, previous, start, frames, portrait, voice, titles, out }: SectionInput): Promise<void> {
  const args = [...RADIO_FILTER_THREADS, "-stream_loop", "-1", "-i", loop.file, "-i", portrait, "-ss", String(start), "-i", voice];
  const filters: string[] = [];
  const background = previous ? "[scene]" : "[0:v]";

  if (previous) {
    const seek = previous.seconds % previous.loop.seconds;
    const fade = Math.min(layout.dissolveSeconds, frames / STILL_FPS);
    args.push("-stream_loop", "-1", "-ss", String(seek), "-t", String(fade), "-i", previous.loop.file);
    filters.push(`[3:v]fps=${STILL_FPS},settb=AVTB,setpts=PTS-STARTPTS[before]`,
      `[0:v]fps=${STILL_FPS},settb=AVTB,setpts=PTS-STARTPTS[after]`, `[before][after]xfade=duration=${fade}:offset=0[scene]`);
  }
  const subtitles = filterPath(titles);
  const fonts = filterPath(path.resolve("pipeline/fonts"));
  const voiceTrace = `showwaves=s=${wave.columns}x${wave.height}:mode=cline:draw=full:colors=${wave.color}:rate=${STILL_FPS}:scale=cbrt`;
  const columns = `scale=${wave.width}:${wave.height}:flags=neighbor,drawgrid=w=${wave.width / wave.columns}:h=ih:t=${wave.columnGap}:c=black`;
  const backdrop = `drawbox=x=${wave.x - wave.padding}:y=${wave.y - wave.padding}:w=${wave.width + wave.padding * 2}:h=${wave.height + wave.padding * 2}:color=${wave.backdrop}:t=fill`;
  filters.push(
    `${background}scale=${layout.width}:${layout.height}:flags=bilinear[canvas]`,
    `[1:v]scale=${layout.portraitWidth}:${layout.portraitHeight}:force_original_aspect_ratio=decrease,format=rgba[host]`,
    `[canvas][host]overlay=x=(${layout.portraitWidth}-w)/2:y=H-h[hosted]`,
    `[2:a]aformat=channel_layouts=mono,aresample=48000,volume=${wave.displayGain},${voiceTrace},${columns},format=rgba,colorkey=black:similarity=0.03[wave]`,
    `[hosted]${backdrop}[station]`,
    `[station][wave]overlay=x=${wave.x}:y=${wave.y}:eof_action=pass[radio]`,
    `[radio]setpts=PTS+${start}/TB,ass=filename='${subtitles}':fontsdir='${fonts}',setpts=PTS-STARTPTS[v]`,
  );
  const graph = filters.join(";");
  await ffmpeg([...args, "-filter_complex", graph, "-map", "[v]", "-frames:v", String(frames), ...RADIO_ENCODER, out]);
}

/** Render context shared by chronologically ordered background sections. */
type SectionsInput = {
  /** Visual and audio sources for this story. */
  program: RadioVideoInput;
  /** Unique scratch path removed after mux. */
  work: string;
  /** Channel graphics and captions on the continuous story clock. */
  titles: string;
};

/** Encode one section and tell the observer how it went. */
async function renderObservedSection({ input, section, hooks }: ObservedSection): Promise<void> {
  hooks?.onStart(section);
  try {
    await renderSection(input);
  } catch (error) {
    hooks?.onError(section);
    throw error;
  }
  hooks?.onDone({ ...section, file: input.out });
}

/** A section encode together with its observer. */
interface ObservedSection {
  input: SectionInput;
  section: RadioSection;
  hooks?: RadioSectionHooks;
}

/** Round cumulative boundaries to frames so timing errors cannot accumulate across an hour. */
async function renderSections({ program, work, titles }: SectionsInput): Promise<string[]> {
  const loops = new Map<string, BackgroundLoop>();
  const sections: string[] = [];
  let elapsed = 0;
  let previous: SectionInput["previous"];
  for (const section of program.backgrounds) {
    const key = section.file ?? program.fallbackImage;
    if (!key) {
      throw new Error("Đoạn radio thiếu cả clip nền và ảnh dự phòng.");
    }

    const existing = loops.get(key);
    const loopPath = path.join(work, `loop-${loops.size}.mp4`);
    const stock = Boolean(section.file);
    const loop = existing ?? await prepareLoop({ stock, source: key, out: loopPath });
    loops.set(key, loop);
    const startFrame = Math.round(elapsed * STILL_FPS);

    elapsed += section.seconds;
    const frames = Math.round(elapsed * STILL_FPS) - startFrame;
    const name = `section-${sections.length}.mp4`;
    const sectionPath = path.join(work, name);
    const start = startFrame / STILL_FPS;
    const input = { loop, previous, frames, start, portrait: program.portrait, voice: program.narration.audio, titles, out: sectionPath };
    const placement = { index: sections.length, total: program.backgrounds.length, start, seconds: frames / STILL_FPS };
    await renderObservedSection({ input, section: placement, hooks: program.hooks });
    previous = { loop, seconds: frames / STILL_FPS };
    sections.push(`file '${name}'`);
  }

  return sections;
}

/** Encode independent picture sections and mux the continuous narration or final mix once. */
export async function renderRadioVideo(program: RadioVideoInput): Promise<void> {
  const plannedSeconds = program.backgrounds.reduce((total, section) => total + section.seconds, 0);
  const validDurations = program.backgrounds.length > 0 && program.backgrounds.every(({ seconds }) => Number.isFinite(seconds) && seconds > 0);
  const matchesVoice = Number.isFinite(program.narration.seconds) && Math.abs(plannedSeconds - program.narration.seconds) < 1 / STILL_FPS;
  if (!validDurations || !matchesVoice) {
    throw new Error("Thời lượng các đoạn radio phải phủ đủ giọng đọc.");
  }

  const work = await mkdtemp(path.join(program.dir, "radio-"));
  try {
    const titles = path.join(work, "titles.ass");
    await writeFile(titles, radioTitles(program));
    const sections = await renderSections({ program, work, titles });
    const list = path.join(work, "sections.txt");
    await writeFile(list, sections.join("\n"));
    const finished = path.join(work, "finished.mp4");
    const audio = program.soundtrack ?? program.narration.audio;
    await ffmpeg(["-f", "concat", "-i", list, "-i", audio, "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-t", String(program.narration.seconds), "-movflags", "+faststart", finished]);
    await rename(finished, program.out);
  } finally {
    await program.hooks?.settle();
    await rm(work, { recursive: true, force: true });
  }
}

/** Giữ hình gốc khi bản xuất cũ thiếu chân dung hoặc clip nền riêng. */
export interface RadioCaptionPatch {
  /** Video gốc đã có nền và người kể. */
  original: string;
  /** Mốc đầu theo video gốc. */
  start: number;
  /** Thời lượng đoạn cần thay. */
  seconds: number;
  /** Các câu thay đổi tính từ đầu đoạn. */
  cues: Cue[];
  /** Thư mục tạm của job. */
  dir: string;
  /** Clip thành phẩm cùng FPS với bản gốc. */
  out: string;
  /** Khung hình/giây của đoạn xuất; mặc định theo RADIO. */
  fps?: number;
}

/** Đặt lại vùng phụ đề của đúng câu đã sửa trên khung hình gốc khi không đổi nền hoặc chân dung. */
export async function renderRadioCaptionPatch(patch: RadioCaptionPatch) {
  const captionFloor = layout.height - layout.captionMargin - layout.captionSize * (layout.linesPerPage + 1);
  const box = `{\\an7\\pos(0,${captionFloor})\\bord0\\shad0\\1c&H101010&\\p1}m 0 0 l ${layout.width} 0 ${layout.width} ${layout.height - captionFloor} 0 ${layout.height - captionFloor}{\\p0}`;
  const events: Cue[] = [];
  for (const cue of patch.cues) {
    events.push({ ...cue, text: box }, ...captionPages(cue));
  }
  const captions = toAss(events, { width: layout.width, height: layout.height, fontSize: layout.captionSize, marginV: layout.captionMargin });
  await burnCaptionPatch(patch, captions);
}

/** Dựng trên ảnh sạch vì phụ đề cũ đã đốt vào bản xuất. */
export async function renderLifeCaptionPatch(patch: RadioCaptionPatch) {
  const cues = patch.cues.map(cue => ({ ...cue, text: assLiteral(cue.text) }));
  const captions = toAss(cues, { width: layout.width, height: layout.height, ...LIFE_LONG_CAPTION, karaoke: true });
  await burnCaptionPatch({ ...patch, fps: LIFE_PICTURE_FPS }, captions);
}

/** Mã hoá đoạn hình với track ASS theo đúng định dạng nguồn. */
export async function burnCaptionPatch(patch: RadioCaptionPatch, captions: string) {
  const filename = path.join(patch.dir, `${path.basename(patch.out)}.ass`);
  await writeFile(filename, captions);
  const fontDirectory = filterPath(path.resolve("pipeline/fonts"));
  const fps = patch.fps ?? STILL_FPS;
  const filter = `fps=${fps},scale=${layout.width}:${layout.height},setsar=1,ass=filename='${filterPath(filename)}':fontsdir='${fontDirectory}'`;
  await ffmpeg(["-ss", String(patch.start), "-i", patch.original, "-t", String(patch.seconds), "-map", "0:v:0", "-vf", filter, ...RADIO_ENCODER, patch.out]);
}
