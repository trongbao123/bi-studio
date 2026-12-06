// Nhớ lại kết quả tìm/vẽ tranh THEO NỘI DUNG (artQuery+artPrompt), không theo cảnh — nhiều cảnh (kể cả các
// phần `splitLong` chia từ một cảnh dài, hay cảnh song song trong `pool`) có cùng nội dung tranh chỉ tìm/vẽ
// MỘT lần, dùng chung file ảnh (chủ kênh chốt 6/12/2026 "ít ảnh, ảnh đẹp" — xem design brief
// HISTORY-FEWER-IMAGES §1 AC-1). Tách khỏi `history-render.ts` (đã sát ngưỡng 400 dòng) vì phần này là module
// THUẦN, test được không cần ffmpeg/Commons/Codex thật.
import { createHash } from "node:crypto";
import type { Shot } from "@/lib/story/storyboard";

/** Đủ dài để không đụng độ giữa vài trăm khoá/video, ngắn để đọc được trong tên thư mục/log. */
const KEY_LENGTH = 12;

/**
 * Khoá nội dung tranh của một cảnh — hai cảnh có cùng artQuery+artPrompt (kể cả do `splitLong` chia từ một
 * cảnh dài) ra cùng khoá, để `memoByKey` coi là MỘT nội dung, tìm/vẽ chung một lần (AC-1).
 */
export function artCacheKey(shot: Pick<Shot, "artQuery" | "artPrompt">): string {
  const content = `${shot.artQuery ?? ""}\n${shot.artPrompt ?? ""}`;
  return createHash("sha1").update(content).digest("hex").slice(0, KEY_LENGTH);
}

/** Việc cần nhớ theo khoá — `key` để tra/nhớ, phần còn lại là ngữ cảnh `fn` cần để LÀM việc đó lần đầu. */
type KeyedJob = { key: string };

/** Việc tìm/vẽ tranh theo khoá nội dung — `shot` chỉ dùng ở lần gọi ĐẦU cho mỗi khoá (để biết query/prompt/narration vẽ gì); các lời gọi sau cùng khoá dùng lại kết quả, không đọc lại `shot`. */
export type ArtCacheJob = { key: string; shot: Shot };

/**
 * Nhớ kết quả theo `key`: nhiều lời gọi cùng khoá (kể cả chạy song song trong `pool`) chỉ chạy `fn` MỘT lần,
 * cùng chờ một promise (AC-1). Lỗi thì xoá khoá khỏi bộ nhớ ngay — lần gọi SAU (cảnh khác đang chờ cùng khoá,
 * hoặc lượt dựng kế tiếp) được thử lại thật, không bị kẹt vĩnh viễn ở một lần lỗi tạm thời (Commons/AI sập) —
 * khác `memoizeAsync` (ffmpeg.ts, nhớ MÃI kể cả lỗi) vì đó dùng cho việc chỉ-chạy-một-lần-cho-cả-video theo
 * MỘT khoá cố định (lính giấy), không phải nhiều khoá khác nhau trong cùng video.
 */
export function memoByKey<T extends KeyedJob, R>(fn: (job: T) => Promise<R>): (job: T) => Promise<R> {
  const inFlight = new Map<string, Promise<R>>();
  return (job: T) => {
    const existing = inFlight.get(job.key);
    if (existing) return existing;
    const started = fn(job).catch((e) => {
      inFlight.delete(job.key);
      throw e;
    });
    inFlight.set(job.key, started);
    return started;
  };
}

/** Số ảnh tranh KHÁC NHAU thật sự dùng trong video — nhiều cảnh dùng chung một file (cùng khoá) chỉ tính 1 lần (AC-4). */
export function uniqueArtCount(images: readonly { file: string }[]): number {
  return new Set(images.map((image) => image.file)).size;
}
