import path from "node:path";
import { writeFile } from "node:fs/promises";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";
import type { RadioEditorCue } from "@/lib/radio-editor/types";
import type { RadioExportSnapshot } from "@/lib/radio-editor/export";
import { ffmpeg, duration } from "./ffmpeg";
import { downloadReleaseAsset, uploadAsset } from "./release";
import { speakVieneu } from "./tts-vieneu";

/** Nguồn âm thanh và bản thu đã được xác thực theo snapshot. */
interface RadioAudioRequest {
  /** Thư mục tạm riêng của lượt dựng. */
  dir: string;
  /** Video sở hữu bản dựng. */
  videoId: number;
  /** Release nhận các asset mới. */
  releaseId: number;
  /** Nội dung đã được đóng băng khi xếp hàng. */
  snapshot: RadioExportSnapshot;
  /** ID asset hiện có của video. */
  assets: Record<string, number>;
  /** Preset đọc của người kể. */
  voice: string;
  /** Bản thu giọng riêng trên đồng hồ gốc. */
  dry: string;
  /** Soundtrack chứa giọng và nhạc. */
  mix: string;
  /** Câu phụ đề đã chiếu từ bản nháp. */
  cues: RadioEditorCue[];
}

/** Mỗi câu đã đọc được cache theo revision để không trả phí đọc lại ở lượt xuất sau. */
interface TimedSpeechFile {
  /** Mốc đầu tính bằng giây. */
  start: number;
  /** Mốc cuối tính bằng giây. */
  end: number;
  /** File media trong thư mục dựng. */
  file: string;
}

/** Dữ liệu ghép các khoảng trên cùng trục thời gian. */
interface VoiceWindowsInput {
  /** Thư mục tạm riêng của lượt dựng. */
  dir: string;
  /** Tệp âm thanh gốc. */
  original: string;
  /** Tệp âm thanh đích. */
  output: string;
  /** Tổng độ dài cần giữ. */
  seconds: number;
  /** Các khoảng thay lời theo thứ tự thời gian. */
  windows: TimedSpeechFile[];
}

/** Nối các khoảng gốc và câu thay thế trên cùng đồng hồ, giữ nguyên mọi khoảng lặng. */
async function replaceVoiceWindows(audio: VoiceWindowsInput) {
  const lines: string[] = ["ffconcat version 1.0"];
  let cursor = 0;
  for (const item of audio.windows) {
    if (item.start < cursor) {
      throw new Error("Các câu cần đọc lại có timestamp chồng nhau.");
    }

    if (item.start > cursor) {
      lines.push(`file '${audio.original}'`, `inpoint ${cursor}`, `outpoint ${item.start}`, `duration ${item.start - cursor}`);
    }
    lines.push(`file '${item.file}'`, `outpoint ${item.end - item.start}`, `duration ${item.end - item.start}`);
    cursor = item.end;
  }
  if (cursor < audio.seconds) lines.push(`file '${audio.original}'`, `inpoint ${cursor}`, `outpoint ${audio.seconds}`);
  const list = path.join(audio.dir, `${path.basename(audio.output)}.txt`);
  await writeFile(list, lines.join("\n"));
  await ffmpeg(["-segment_time_metadata", "1", "-f", "concat", "-safe", "0", "-i", list, "-map", "0:a:0",
    "-af", "aselect=concatdec_select,asetpts=N/SR/TB,apad", "-t", String(audio.seconds), "-c:a", "aac", "-b:a", "160k", audio.output]);
}

/** Chỉ đọc lại lời đã đổi. AMix cũ thiếu stem nhạc giữ được soundtrack ngoài cửa sổ thay lời. */
export async function radioEditorAudio(request: RadioAudioRequest) {
  const windows: TimedSpeechFile[] = [];
  const indexed = request.snapshot.source.cues.map(cue => [cue.index, cue] as const);
  const originals = new Map(indexed);
  for (const cue of request.cues) {
    const original = originals.get(cue.index);
    if (!original || original.speechText === cue.speechText) {
      continue;
    }

    const edit = request.snapshot.edits.findLast(item => item.change.kind === RadioEditKind.Speech && item.change.cueIndex === cue.index);
    if (!edit) {
      throw new Error("Câu đã đổi thiếu revision lời đọc.");
    }

    const name = `radio-voice-${edit.revision}.m4a`;
    const file = path.join(request.dir, name);
    const saved = request.assets[name];
    if (saved) {
      await downloadReleaseAsset(saved, file);
    } else {
      const wav = path.join(request.dir, `line-${edit.revision}.wav`);
      await speakVieneu(cue.speechText, wav, request.voice);
      const seconds = cue.end - cue.start;
      const rate = Math.max(1, (await duration(wav)) / seconds);
      await ffmpeg(["-i", wav, "-af", `atempo=${rate},apad`, "-t", String(seconds), "-ar", "48000", "-ac", "2", "-c:a", "aac", file]);
      await uploadAsset(request.videoId, request.releaseId, file);
    }
    windows.push({ start: cue.start, end: cue.end, file });
  }
  if (!windows.length) {
    return { voice: request.dry, mix: request.mix };
  }


  const seconds = request.snapshot.source.duration;
  const dry = path.join(request.dir, "original-dry.wav");
  const voice = path.join(request.dir, "editor-voice.m4a");
  const mix = path.join(request.dir, "editor-mix.m4a");

  await ffmpeg(["-i", request.dry, "-vn", "-ar", "48000", "-ac", "2", dry]);
  const replacements: TimedSpeechFile[] = [];
  for (const item of windows) {
    const wav = `${item.file}.wav`;
    await ffmpeg(["-i", item.file, "-ar", "48000", "-ac", "2", wav]);
    replacements.push({ ...item, file: wav });
  }
  await replaceVoiceWindows({ dir: request.dir, original: dry, output: voice, seconds, windows: replacements });
  const musicId = request.snapshot.assets["radio-music.m4a"];
  const sfxId = request.snapshot.assets["radio-sfx.m4a"];
  if (musicId || sfxId) {
    const music = musicId ? path.join(request.dir, "music.m4a") : undefined;
    const sfx = sfxId ? path.join(request.dir, "sfx.m4a") : undefined;

    if (music && musicId) {
      await downloadReleaseAsset(musicId, music);
    }

    if (sfx && sfxId) {
      await downloadReleaseAsset(sfxId, sfx);
    }

    const { mixSoundtrack } = await import("./render");
    await mixSoundtrack({ dir: request.dir, voiceFile: voice, music, sfx, musicGain: 1, duck: true, noMusic: !music, out: mix });
  } else {
    const soundtrack = path.join(request.dir, "original-mix.wav");
    await ffmpeg(["-i", request.mix, "-vn", "-ar", "48000", "-ac", "2", soundtrack]);
    await replaceVoiceWindows({ dir: request.dir, original: soundtrack, output: mix, seconds, windows: replacements });
  }

  return { voice, mix };
}
