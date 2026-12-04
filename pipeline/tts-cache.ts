// File giọng đọc cache theo SỐ THỨ TỰ đoạn (tts-<giọng>-<i>.wav) — văn bản đổi (vd bỏ câu đọc tên chương) thì ranh giới đoạn xê dịch
// mà file cũ vẫn được dùng → audio cũ, phụ đề/cảnh tính theo chữ mới, lệch cả video. Ghi kèm văn bản đã đọc để phát hiện.
import { createHash } from "node:crypto";
import type { SpeechTurn } from "./tts";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { packChunks, sentences } from "./text";

/** Trần ký tự một lượt đọc (khớp giới hạn của VieNeu/ivoi; đoạn dài hơn được chia ở ranh giới câu). */
export const MAX_TTS_CHARS = 4000;

/** Các đoạn đọc của một văn bản; mỗi đoạn là danh sách câu, đọc thành 1 file `tts-<giọng>-NNN.wav`. */
export const ttsChunks = (text: string) => packChunks(sentences(text), MAX_TTS_CHARS);

/** Tên file an toàn cho giọng có dấu/khoảng trắng ("vieneu-Đức Trí" → "vieneu-Duc_Tri"); tên ivoi/Gemini giữ nguyên. */
export const fileSafe = (voice: string) =>
  voice.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\w-]/g, "_");

/** File giọng của đoạn thứ `index` — một nguồn tên duy nhất cho narrate() và bước prefetch Kaggle. */
export const ttsChunkFile = (dir: string, voice: string, index: number) => path.join(dir, `tts-${fileSafe(voice)}-${String(index).padStart(3, "0")}.wav`);

const mark = (wav: string) => `${wav}.txt`;

/** Ghi văn bản vừa đọc cạnh file giọng. */
export async function markTts(wav: string, text: string) {
  await writeFile(mark(wav), text);
}

/**
 * Văn bản đã đọc khác `text` → xoá file giọng + các bản dẫn xuất (`derived`, vd bản tăng tốc) để đọc lại.
 * Chưa có dấu văn bản (cache từ trước bản sửa này) thì giữ nguyên: không biết chắc thì không đốt lượt giọng (10 lượt/ngày).
 */
export async function dropStaleTts(wav: string, derived: string[], text: string) {
  const said = await readFile(mark(wav), "utf8").catch(() => null);
  if (said === null || said === text) return;
  await Promise.all([wav, ...derived, mark(wav)].map((f) => rm(f, { force: true })));
}


/** Tên cache chung cho một lượt thoại với giọng và chỉ dẫn tương ứng. */
export function castChunkFile(dir: string, group: SpeechTurn[], index: number): string {
  const key = createHash("sha1").update(JSON.stringify(group)).digest("hex").slice(0, 10);
  return path.join(dir, `tts-cast-${String(index).padStart(3, "0")}-${key}.wav`);
}
