// Nhớ lại kết quả tìm/vẽ tranh THEO NỘI DUNG (artQuery+artPrompt), không theo cảnh — nhiều cảnh (kể cả các
// phần `splitLong` chia từ một cảnh dài, hay cảnh song song trong `pool`) có cùng nội dung tranh chỉ tìm/vẽ
// MỘT lần, dùng chung file ảnh (chủ kênh chốt 6/12/2026 "ít ảnh, ảnh đẹp" — xem design brief
// HISTORY-FEWER-IMAGES §1 AC-1). Tách khỏi `history-render.ts` (đã sát ngưỡng 400 dòng) vì phần này là module
// THUẦN, test được không cần ffmpeg/Commons/Codex thật.
import { createHash } from "node:crypto";
import { CAMERA_ZOOM_HOLD, type Edl } from "@/lib/crew/edl";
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

/** Ảnh tranh KHÔNG trùng FILE, giữ ảnh gặp TRƯỚC — nhiều cảnh dùng chung một file (cùng khoá, AC-1) chỉ còn
 * 1 bản ghi, cho thống kê "đã tìm/vẽ bao nhiêu tranh" (vd `artBreakdown` của crew_jobs image-artist/archivist,
 * review vòng 1 minor-a: trước đây đếm theo CẢNH nên thổi phồng số tranh thật sự tốn công tìm/vẽ). */
export function uniqueArtImages<T extends { file: string }>(images: readonly T[]): T[] {
  const seen = new Set<string>();
  return images.filter((image) => {
    if (seen.has(image.file)) return false;
    seen.add(image.file);
    return true;
  });
}

/** Số ảnh tranh KHÁC NHAU thật sự dùng trong video — nhiều cảnh dùng chung một file (cùng khoá) chỉ tính 1 lần (AC-4). */
export function uniqueArtCount(images: readonly { file: string }[]): number {
  return uniqueArtImages(images).length;
}

/** Khoá nội dung tranh của shot ở chỉ số `index`, hoặc `null` khi không phải cảnh "art" — dùng để nhận ra các
 * phần render LIÊN TIẾP của CÙNG một tranh (do `splitLong` chia). */
function artKeyAt(shots: readonly Shot[], index: number): string | null {
  const shot = shots[index];
  return shot?.kind === "art" ? artCacheKey(shot) : null;
}

/** Input của `lockStillArtGroups` — `edl` đã qua Film Editor/giữ chân, `shots` là danh sách Shot RENDER THỜI
 * GIAN THỰC (cùng chỉ số với `edl.shots`, xem `shotIdOf`) để biết shot nào thuộc cảnh "art" và khoá nội dung gì. */
export type LockStillArtGroupsInput = { edl: Edl; shots: readonly Shot[] };

/**
 * Ép camera đứng yên + chuyển cảnh cắt cứng cho các phần render LIÊN TIẾP của CÙNG một tranh (review vòng 1
 * HISTORY-FEWER-IMAGES AC-2): `styleOverrideFor` (scene-grade.ts) lấy camera của cảnh "art" từ EDL Film Editor
 * (AI chọn push_in/pan_right độc lập cho từng shot), KHÔNG từ `shot.camera` — nên ép máy quay ở `splitLong`
 * (storyboard.ts) chỉ có hiệu lực khi EDL AI hỏng, không chặn được AI cho phần 2/3 của một tranh 20–40s zoom/
 * lia riêng. Phải ép lại Ở ĐÚNG `Edl` (sau khi Film Editor chạy, trước khi dựng) mới chắc chắn có hiệu lực.
 * MỌI shot trong một nhóm (kể cả phần ĐẦU) đều bị ép camera đứng yên — một tranh đứng 20–40s mà có dù chỉ MỘT
 * phần zoom/lia khác vẫn nhìn giật. Riêng CHUYỂN CẢNH: chỉ chuyển cảnh GIỮA các phần cùng khoá (phần SAU, nối
 * tiếp phần trước CÙNG khoá) bị ép cắt thẳng; chuyển cảnh VÀO phần đầu của nhóm (từ shot khác khoá/không phải
 * "art" đứng trước) giữ nguyên AI chọn — review vòng 2 minor-1: TSDoc bản trước nói sai là "phần đầu giữ
 * camera AI", code luôn ép hold cho mọi phần, chỉ transitionIn của phần đầu là được giữ.
 */
export function lockStillArtGroups({ edl, shots }: LockStillArtGroupsInput): Edl {
  const shotsPatched = edl.shots.map((edlShot, index) => {
    const key = artKeyAt(shots, index);
    if (key === null) return edlShot;
    const inGroup = key === artKeyAt(shots, index - 1) || key === artKeyAt(shots, index + 1);
    if (!inGroup) return edlShot;
    const continuesPreviousPart = key === artKeyAt(shots, index - 1);
    return {
      ...edlShot,
      camera: CAMERA_ZOOM_HOLD,
      transitionIn: continuesPreviousPart ? { ...edlShot.transitionIn, type: "cut" as const } : edlShot.transitionIn,
    };
  });
  return { ...edl, shots: shotsPatched };
}
