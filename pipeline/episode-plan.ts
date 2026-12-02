// Phần thuần của chế độ "tập dài mỗi ngày" (không đụng DB/ffmpeg) — dễ test.
// Mỗi ngày đăng 1 tập ghép từ `episodeChapters` chương; video chương chỉ render nội bộ.
import type { Video, VideoMeta } from "@/db/schema";
import { formatTimestamp } from "./compile-plan";

/**
 * Trần kho tập chờ đăng MỖI BỘ (đã dựng + lên YouTube riêng tư, lịch do rotateSchedule xếp xoay vòng).
 * Chủ kênh muốn sản xuất liên tục, không chờ lịch đăng → trần cao (30 tập ≈ 4 tháng lịch khi 4 bộ xoay vòng);
 * nút cổ chai thật là quota giọng đọc/ảnh, hết thì tự dừng. Ghi đè: biến môi trường EPISODE_BUFFER.
 */
export const EPISODE_BUFFER = Math.max(1, Number(process.env.EPISODE_BUFFER ?? 30));
/** Kho chưa đủ thì được viết tới gấp mấy lần chỉ tiêu ngày để bù (6 chương/ngày ≈ 136 ảnh, vừa quota ảnh free). */
export const CATCH_UP_FACTOR = 2;
/** Ảnh tối đa mỗi video chương: 3 chương/ngày × 30 ≈ 90 ảnh, vừa quota ảnh free. */
export const EPISODE_MAX_IMAGES = 80;
/** Chương thường (đăng lẻ) giữ trần cũ. */
const DEFAULT_MAX_IMAGES = 30;
/** Video chương nội bộ: 1 ảnh ~30 giây (ảnh đổi theo diễn biến truyện). */
const EPISODE_IMAGE_SECONDS = 30;
/** Video chương thường: 1 ảnh ~25 giây, tối đa 30. */
const DEFAULT_IMAGE_SECONDS = 25;
const MIN_IMAGES = 6;
const SHORT_IMAGE_SECONDS = 3.5;
/** Lệch giờ VN so với UTC (+7h) — `pipeline/crew/daily-brief.ts` dùng lại để tính mốc đầu/cuối một ngày VN theo UTC. */
export const VN_OFFSET_MS = 7 * 3600_000; // clean-scan-allow: hằng số giờ lệch VN/UTC đã có từ trước (vnDay), chỉ thêm export, không phải số magic mới

/** Ngày theo giờ Việt Nam (YYYY-MM-DD) — marker "đã viết hôm nay" reset lúc 0h VN. */
export function vnDay(at = new Date()) {
  return new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Tên dòng ai_usage đếm số chương đã viết trong ngày VN của một bộ truyện. */
export const writtenMarker = (seriesId: number) => `_written_${seriesId}`;

/**
 * Số chương cần viết thêm lượt này: viết trước liên tục tới khi kho đủ `maxEpisodes` tập, đến ngày thì đăng
 * (kho tính theo chương: tập chờ đăng × chương/tập + chương lẻ chưa vào tập).
 * Mỗi ngày tối đa CATCH_UP_FACTOR × chỉ tiêu: viết đúng chỉ tiêu thì kho không bao giờ dày lên (đăng 1 tập = viết 1 tập),
 * lỡ 1 lượt là hụt. Kho đầy thì chỉ viết bù đúng phần đã đăng.
 */
export function chaptersToWrite(o: { chaptersPerDay: number; writtenToday: number; stockChapters: number; episodeChapters: number; maxEpisodes?: number }) {
  const room = (o.maxEpisodes ?? EPISODE_BUFFER) * o.episodeChapters - o.stockChapters;
  return Math.max(0, Math.min(o.chaptersPerDay * CATCH_UP_FACTOR - o.writtenToday, room));
}

/** Đoạn mở đầu cao trào: ~3,5 giây đổi 1 ảnh (dồn dập như Short — đây là đoạn quyết định người xem ở lại hay thoát), 8–14 ảnh. */
export function coldOpenSceneCount(seconds: number) {
  return Math.min(14, Math.max(8, Math.round(seconds / COLD_OPEN_IMAGE_SECONDS)));
}
const COLD_OPEN_IMAGE_SECONDS = 3.5;

/** Short: ~3,5 giây đổi 1 ảnh (người lướt Shorts bỏ đi nếu hình đứng yên), 5–30 ảnh. */
export function shortSceneCount(seconds: number) {
  return Math.min(30, Math.max(5, Math.round(seconds / SHORT_IMAGE_SECONDS)));
}

/** Hai phút đầu của chương nội bộ đổi ảnh nhanh (~6 giây/ảnh) — phút đầu quyết định người xem từ đề xuất ở lại hay thoát. */
export const FAST_OPEN_SECONDS = 120;
const FAST_OPEN_IMAGE_SECONDS = 6;

/**
 * Lịch ảnh của video chương nội bộ: `FAST_OPEN_SECONDS` đầu chia ~6 giây/ảnh (20 ảnh), phần sau 1 ảnh/30 giây
 * (tối đa EPISODE_MAX_IMAGES). Trả mốc [start, end] liền nhau, phủ kín [0, seconds]; `zoom` = đoạn thuộc 2 phút đầu.
 * Chương ngắn hơn 2 phút thì cả chương theo nhịp nhanh.
 */
export function planChapterScenes(seconds: number, opener = false) {
  const head = Math.min(FAST_OPEN_SECONDS, seconds);
  const headCount = Math.max(1, Math.round(head / FAST_OPEN_IMAGE_SECONDS));
  // Chương MỞ ĐẦU tập: 2 phút → phút 30 vẫn nhịp nhanh (~10 giây/ảnh, zoom) — 30 phút đầu tập quyết định giữ chân.
  const hookEnd = opener ? Math.min(HOOK_ZONE_SECONDS, seconds) : head;
  const mid = Math.max(0, hookEnd - head);
  const midCount = mid > 0 ? Math.max(1, Math.round(mid / HOOK_IMAGE_SECONDS)) : 0;
  const rest = seconds - head - mid;
  const restCount = rest > 0 ? Math.min(EPISODE_MAX_IMAGES, Math.max(1, Math.round(rest / EPISODE_IMAGE_SECONDS))) : 0;
  const slice = (from: number, span: number, count: number, zoom: boolean) =>
    Array.from({ length: count }, (_, i) => ({ start: from + (span * i) / count, end: i === count - 1 ? from + span : from + (span * (i + 1)) / count, zoom }));
  return [...slice(0, head, headCount, true), ...slice(head, mid, midCount, true), ...slice(head + mid, rest, restCount, false)];
}

/** Vùng "giữ chân" của tập (user: 30 phút đầu phải cuốn): chương mở đầu tập giữ nhịp nhanh tới đây (giây). */
export const HOOK_ZONE_SECONDS = 30 * 60;
const HOOK_IMAGE_SECONDS = 10;

/**
 * Chương này có mở đầu một tập không: tập gom liền nhau `k` chương sau chương cuối (`lastTo`) của tập đã ghép gần nhất.
 * Thuần, để test. `k` ≤ 0 (không chế độ tập) → false.
 */
export function isEpisodeOpener(number: number, lastTo: number, k: number) {
  return k > 0 && number > lastTo && (number - lastTo - 1) % k === 0;
}

/** Số ảnh cho video chương: nội bộ (tập) 1 ảnh/30 giây, tối đa 80; thường 1 ảnh/25 giây, tối đa 30. Luôn ≥ 6. */
export function imageCount(seconds: number, episode: boolean) {
  const per = episode ? EPISODE_IMAGE_SECONDS : DEFAULT_IMAGE_SECONDS;
  return Math.min(episode ? EPISODE_MAX_IMAGES : DEFAULT_MAX_IMAGES, Math.max(MIN_IMAGES, Math.round(seconds / per)));
}

/**
 * Khung giờ đăng kế tiếp (`hourUtc` mỗi ngày, 1 video/ngày): hôm nay nếu còn ≥ 2 giờ, không thì mai;
 * bỏ qua ngày (UTC) đã có người giữ trong `taken`. Dựng tập trễ → khung tự lùi sang ngày sau.
 */
export function pickPublishSlot(taken: Date[], hourUtc: number, now = new Date()) {
  const days = new Set(taken.map((t) => t.toISOString().slice(0, 10)));
  const slot = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc));
  if (slot.getTime() - now.getTime() < 2 * 3600_000) slot.setUTCDate(slot.getUTCDate() + 1);
  while (days.has(slot.toISOString().slice(0, 10))) slot.setUTCDate(slot.getUTCDate() + 1);
  return slot;
}

/**
 * Như pickPublishSlot nhưng cách video đã xếp gần nhất ít nhất `gapDays` ngày (kênh đăng thưa, vd 3 ngày/video).
 * gapDays ≤ 1 = mỗi ngày một video như cũ.
 */
export function pickSpacedSlot(taken: Date[], hourUtc: number, gapDays: number, now = new Date()) {
  if (gapDays <= 1 || !taken.length) return pickPublishSlot(taken, hourUtc, now);
  const last = Math.max(...taken.map((t) => t.getTime()));
  // Mốc "now" giả: 3 giờ trước khung giờ của ngày (last + gap) → khung đó vẫn còn ≥ 2 giờ nên được chọn.
  const day = new Date(last);
  day.setUTCDate(day.getUTCDate() + gapDays);
  const floor = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hourUtc) - 3 * 3600_000;
  return pickPublishSlot(taken, hourUtc, new Date(Math.max(now.getTime(), floor)));
}

/** Video có tính vào lịch ngày không: video chương thường và tập có; bản gộp 5 chương cũ và Short cắt cảnh có khung riêng nên không. */
export const occupiesDailySlot = (meta: VideoMeta | null) => !meta?.shortClip && (!meta?.compilation || Boolean(meta.compilation.episode));

type BacklogRow = {
  id: number;
  status: Video["status"];
  number: number;
  youtubeVideoId: string | null;
  publishAt: Date | null;
  hasLong: boolean;
  meta: VideoMeta | null;
};

/** `held` (QC giữ lại, §8.4 Task 12) không tự sửa được — tính CÙNG `failed` trong mọi phép loại backlog dưới
 * đây (video chết, chờ chủ kênh xem tay), không chặn job tự động làm tiếp đề tài mới. */
function isBacklogDead(status: Video["status"]): boolean {
  return status === "failed" || status === "held";
}

/**
 * Hàng tồn của chế độ tập: `upcoming` = tập chưa lên sóng (đang dựng / chờ đăng, không tính tập lỗi/giữ lại);
 * `loose` = video chương chưa thuộc tập nào, chưa đăng lẻ, và số chương lớn hơn mọi chương đã đăng lẻ
 * (chương cũ đã đăng lẻ giữ nguyên, tập đầu bắt đầu sau chúng). `ready` = loose đã render xong, sẵn ghép.
 */
export function episodeBacklog<T extends BacklogRow>(rows: T[], now = new Date()) {
  const episodes = rows.filter((r) => r.meta?.compilation?.episode);
  const upcoming = episodes.filter((r) => !isBacklogDead(r.status) && (!r.publishAt || r.publishAt > now));
  const used = new Set(episodes.filter((r) => !isBacklogDead(r.status)).flatMap((r) => r.meta!.compilation!.videoIds));
  const publishedMax = Math.max(0, ...rows.filter((r) => !r.meta?.compilation && r.youtubeVideoId).map((r) => r.number));
  const loose = rows.filter((r) => !r.meta?.compilation && !r.youtubeVideoId && !isBacklogDead(r.status) && r.status !== "published" && r.number > publishedMax && !used.has(r.id));
  const ready = loose.filter((r) => r.status === "ready" && r.hasLong);
  return { upcoming, loose, ready };
}

export type TocItem = { number: number; title: string; seconds: number; sub: { start: number; title: string }[] };

/**
 * Mục lục YouTube cho tập: mỗi chương một mốc "Chương N: …" rồi các mục con "· tên đoạn" (cộng dồn thời lượng các chương trước).
 * Mục con đầu (00:00 của chương) bỏ vì trùng mốc chương.
 */
export function buildEpisodeToc(items: TocItem[], intro?: { seconds: number; title: string }) {
  const toc: { start: number; title: string }[] = [];
  // Đoạn mở đầu cao trào nằm trước chương đầu: mốc 00:00 là nó (YouTube bắt buộc chương đầu ở 00:00), các chương dời theo.
  let offset = intro && intro.seconds > 0 ? intro.seconds : 0;
  if (offset) toc.push({ start: 0, title: intro!.title });
  for (const it of items) {
    toc.push({ start: offset, title: `Chương ${it.number}: ${it.title}` });
    for (const s of it.sub.slice(1)) toc.push({ start: offset + s.start, title: `· ${s.title}` });
    offset += it.seconds;
  }
  return toc;
}

/** Dạng text của mục lục (để test/hiển thị). */
export const tocText = (toc: { start: number; title: string }[]) => toc.map((t) => `${formatTimestamp(t.start)} ${t.title}`).join("\n");

/** Nhãn thời lượng cho tiêu đề: "FULL 2H" (làm tròn giờ, tối thiểu 1H). */
export const fullLabel = (seconds: number) => `FULL ${Math.max(1, Math.round(seconds / 3600))}H`;

/** Nhãn góc thumbnail kèm thời lượng: "FULL 1H30" (làm tròn 5 phút); dưới 5 phút lẻ thì "FULL 2H". */
export function fullBadge(seconds: number) {
  const totalMin = Math.max(60, Math.round(seconds / 300) * 5);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `FULL ${h}H${String(m).padStart(2, "0")}` : `FULL ${h}H`;
}

/** Khung máy quay ảo trên CÙNG một ảnh (tỉ lệ theo cạnh ảnh): toàn cảnh, cận giữa-trên (mặt), trung cảnh trái/phải. */
export type Framing = { x: number; y: number; w: number };
export const SHOT_FRAMINGS: Framing[] = [
  { x: 0, y: 0, w: 1 },
  { x: 0.18, y: 0.06, w: 0.64 },
  { x: 0, y: 0.1, w: 0.8 },
  { x: 0.2, y: 0.1, w: 0.8 },
];
/** Kênh top (Não Phẳng Tu Tiên) đổi hình ~3–4s/lần (13–15 cắt/phút); ta cắt góc máy ~4s, tối đa 4 shot/ảnh. */
export const SHOT_TARGET_SECONDS = 4;
const SHOT_MIN_SECONDS = 1.5;

/**
 * Chia 1 cảnh [start, end] thành các shot ~SHOT_TARGET_SECONDS, ranh giới shot dời về mốc HẾT CÂU (`sentenceEnds`) gần nhất
 * trong ±40% độ dài shot; shot ngắn hơn SHOT_MIN_SECONDS bị gộp. Mỗi shot một khung (xoay vòng SHOT_FRAMINGS, shot đầu toàn cảnh).
 * Thuần, để test.
 */
export function planShots(start: number, end: number, sentenceEnds: number[], target = SHOT_TARGET_SECONDS): { start: number; end: number; framing: Framing }[] {
  const len = end - start;
  const n = Math.max(1, Math.min(SHOT_FRAMINGS.length, Math.round(len / target)));
  const step = len / n;
  const cuts: number[] = [];
  for (let k = 1; k < n; k++) {
    const b = start + k * step;
    let best = b;
    let dist = Infinity;
    for (const m of sentenceEnds) {
      if (Math.abs(m - b) <= step * 0.4 && Math.abs(m - b) < dist) {
        best = m;
        dist = Math.abs(m - b);
      }
    }
    const prev = cuts.length ? cuts[cuts.length - 1] : start;
    if (best - prev >= SHOT_MIN_SECONDS && end - best >= SHOT_MIN_SECONDS) cuts.push(best);
  }
  const edges = [start, ...cuts, end];
  return edges.slice(0, -1).map((s, k) => ({ start: s, end: edges[k + 1], framing: SHOT_FRAMINGS[k % SHOT_FRAMINGS.length] }));
}

export type RotationEpisode = { id: number; seriesId: number; episodeNo: number };

/**
 * Xếp lịch xoay vòng các tập chưa công chiếu: mỗi ngày (từ `firstDay`, giờ cố định) đăng tập kế tiếp của bộ kế tiếp theo vòng `order`,
 * nối tiếp sau bộ vừa đăng `lastSeries`. Bộ hết tập thì bỏ qua lượt (không để ngày trống). Trong một bộ giữ đúng thứ tự tập.
 * `blockedDays` (yyyy-mm-dd): ngày đã có video khác chiếm. Trả về id → giờ đăng.
 */
export function planRotation(o: { episodes: RotationEpisode[]; order: number[]; lastSeries: number | null; firstDay: Date; blockedDays?: Set<string> }) {
  const order = [...new Set([...o.order, ...o.episodes.map((e) => e.seriesId)])];
  const queues = new Map(order.map((s) => [s, o.episodes.filter((e) => e.seriesId === s).sort((a, b) => a.episodeNo - b.episodeNo || a.id - b.id)]));
  let ptr = o.lastSeries == null ? 0 : (order.indexOf(o.lastSeries) + 1) % Math.max(1, order.length);
  const out = new Map<number, Date>();
  const day = new Date(o.firstDay);
  let left = o.episodes.length;
  while (left > 0) {
    if (!o.blockedDays?.has(day.toISOString().slice(0, 10))) {
      for (let k = 0; k < order.length; k++) {
        const i = (ptr + k) % order.length;
        const ep = queues.get(order[i])!.shift();
        if (!ep) continue;
        out.set(ep.id, new Date(day));
        ptr = (i + 1) % order.length;
        left--;
        break;
      }
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

/**
 * Chia ngày giữa hai kênh (chủ kênh 23/11/2026: "hôm nay cho kênh lịch sử, mai cho chuyện đời, cứ mỗi ngày chia nhau").
 * Ngày VN chẵn/lẻ tính từ mốc 23/11/2026 = ngày lịch sử. Mục đích: hai kênh không giành lượt vẽ Codex (gói Plus) khi render.
 */
export type FocusChannel = "lich-su" | "chuyen-doi";
const FOCUS_ANCHOR = Date.UTC(2026, 10, 23);
export function focusChannel(at = new Date()): FocusChannel {
  const days = Math.round((Date.parse(`${vnDay(at)}T00:00:00Z`) - FOCUS_ANCHOR) / 86_400_000);
  return ((days % 2) + 2) % 2 === 0 ? "lich-su" : "chuyen-doi";
}
