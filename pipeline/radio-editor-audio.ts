import { radioSpeechTempo } from "@/lib/radio-editor/speech";
import { RadioEditConflict } from "@/lib/radio-editor/storage-error";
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
  const parts: string[] = [];
  const originalSlice = async (start: number, end: number) => {
    const name = `${path.basename(audio.output)}-${parts.length}.wav`;
    const file = path.join(audio.dir, name);
    const seconds = end - start;
    await ffmpeg(["-ss", String(start), "-i", audio.original, "-vn", "-af", "apad", "-t", String(seconds),
      "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", file]);
    parts.push(`file '${name}'`);
  };
  let cursor = 0;
  for (const item of audio.windows) {
    if (item.start < cursor) {
      throw new RadioEditConflict("Các câu cần đọc lại có timestamp chồng nhau.");
    }

    if (item.start > cursor) {
      await originalSlice(cursor, item.start);
    }
    parts.push(`file '${path.basename(item.file)}'`);
    cursor = item.end;
  }
  if (cursor < audio.seconds) {
    await originalSlice(cursor, audio.seconds);
  }
  const list = path.join(audio.dir, `${path.basename(audio.output)}.txt`);
  await writeFile(list, parts.join("\n"));
  await ffmpeg(["-f", "concat", "-i", list, "-map", "0:a:0", "-af", "apad", "-t", String(audio.seconds), "-c:a", "aac", "-b:a", "160k", audio.output]);
}

/** Chỉ đọc lại lời đã đổi. AMix cũ thiếu stem nhạc giữ được soundtrack ngoài cửa sổ thay lời. */
export async function radioEditorAudio(request: RadioAudioRequest) {
  if (request.snapshot.source.lifeScenes) {
    return { voice: request.dry, mix: request.mix };
  }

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
      throw new RadioEditConflict("Câu đã đổi thiếu revision lời đọc.");
    }

    const name = `radio-voice-paced-${edit.revision}.m4a`;
    const file = path.join(request.dir, name);
    const saved = request.assets[name];
    if (saved) {
      await downloadReleaseAsset(saved, file);
    } else {
      const wav = path.join(request.dir, `line-${edit.revision}.wav`);
      await speakVieneu(cue.speechText, wav, request.voice);
      const seconds = cue.end - cue.start;
      const rate = radioSpeechTempo(await duration(wav), seconds);
      await ffmpeg(["-i", wav, "-af", `atempo=${rate},apad`, "-t", String(seconds), "-ar", "48000", "-ac", "2", "-c:a", "aac", file]);
      await uploadAsset(request.videoId, request.releaseId, file);
    }
    windows.push({ start: cue.start, end: cue.end, file });
  }
  if (!windows.length) {
    return { voice: request.dry, mix: request.mix };
  }


  const seconds = request.snapshot.source.duration;
  const voice = path.join(request.dir, "editor-voice.m4a");
  const mix = path.join(request.dir, "editor-mix.m4a");

  const replacements: TimedSpeechFile[] = [];
  for (const item of windows) {
    const wav = `${item.file}.wav`;
    const seconds = item.end - item.start;
    await ffmpeg(["-i", item.file, "-af", "apad", "-t", String(seconds), "-ar", "48000", "-ac", "2", wav]);
    replacements.push({ ...item, file: wav });
  }
  await replaceVoiceWindows({ dir: request.dir, original: request.dry, output: voice, seconds, windows: replacements });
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
    await replaceVoiceWindows({ dir: request.dir, original: request.mix, output: mix, seconds, windows: replacements });
  }

  return { voice, mix };
}
