// Đạo diễn chuyện đời: AI đọc CẢ truyện, chia cảnh đúng chỗ truyện đổi cảnh (nơi chốn / thời gian / nhịp cảm xúc), giữ bảng
// nhân vật + bối cảnh cố định cho mọi prompt ảnh. Thay cho cách cũ: cắt giọng đọc thành N khúc dài bằng nhau rồi để model rẻ
// viết prompt từng lô 20 khúc (28/11/2026 chủ kênh: "cảnh chuyển không hợp lý — đạo diễn với edit là ai").
import { z } from "zod";
import { sentences, type Cue } from "@/../pipeline/text";
import type { TextProvider } from "@/lib/ai/types";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { numberSentences, sentenceTimes } from "./storyboard";
import { LIFE_ART_STYLE, LIFE_IMAGE_SECONDS, LIFE_LOOK_RULE, LIFE_MAX_IMAGES } from "./life";

/** Một ảnh không nên ở lại quá lâu (người xem mỏi mắt) — cảnh dài hơn thì tách thành nhiều góc máy. */
export const LIFE_SCENE_MAX_SECONDS = 120;
/** Cảnh ngắn hơn thế nhập vào cảnh trước (ảnh chớp nhoáng gây giật, tốn lượt vẽ). */
export const LIFE_SCENE_MIN_SECONDS = 15;

/**
 * 1/12/2026: người xem rơi ~60% trong 1–2 phút đầu mà 2 phút đầu chỉ có 1–2 ảnh tĩnh → trong khoảng này mỗi ảnh chỉ ~15 giây,
 * luân phiên khung `shot` / `closeUp`; sau đó giữ như cũ.
 */
export const LIFE_OPENING_DENSE_SECONDS = 120;
export const LIFE_OPENING_IMAGE_SECONDS = 15;
/** Nhịp v2: khán giả vẫn rơi quanh phút 2–3 → ảnh ≤ 25 giây tới giây 600 (phần sau chỉ giãn khi chạm trần `LIFE_MAX_IMAGES`). */
export const LIFE_MID_DENSE_SECONDS = 600;
export const LIFE_MID_IMAGE_SECONDS = 25;

/** Một bậc nhịp: tới giây `until` mỗi ảnh ≤ `imageSeconds` giây. */
export type PacingTier = { until: number; imageSeconds: number };

/** Bảng nhịp theo phiên bản; thêm phiên bản sau = thêm một dòng (`lifePacingVersion` chọn giữa v1 và phiên bản mới nhất). */
export const LIFE_IMAGE_PACING: Record<LifePacingVersion, readonly PacingTier[]> = {
  1: [{ until: LIFE_OPENING_DENSE_SECONDS, imageSeconds: LIFE_OPENING_IMAGE_SECONDS }],
  2: [
    { until: LIFE_OPENING_DENSE_SECONDS, imageSeconds: LIFE_OPENING_IMAGE_SECONDS },
    { until: LIFE_MID_DENSE_SECONDS, imageSeconds: LIFE_MID_IMAGE_SECONDS },
  ],
};

/** Phiên bản nhịp ảnh: video đã dựng theo phiên bản nào thì dựng tiếp theo phiên bản đó (đổi nhịp giữa chừng làm ảnh số i lệch cảnh). */
export type LifePacingVersion = 1 | 2;

export type LifePlanTagInput = { version: LifePacingVersion; editTag: string };

/** Nhãn kế hoạch ảnh của đạo diễn AI (`long-plan.tag`): mang phiên bản nhịp + nhãn nội dung truyện. */
export function lifePlanTag({ version, editTag }: LifePlanTagInput): string {
  return `director-v${version}${editTag}`;
}

export type LifePacingChoice = { previousTag: string | null; legacyTag: string; hasImages: boolean };

/**
 * Chọn phiên bản nhịp cho lượt dựng này: thư mục đã có đúng nhãn kiểu cũ (`legacyTag`) và đã có ảnh theo kế hoạch đó thì giữ v1
 * (không xoá ảnh đã vẽ); còn lại — video mới, chưa vẽ ảnh nào, truyện đã sửa, hoặc đã là v2 — dùng v2.
 */
export function lifePacingVersion({ previousTag, legacyTag, hasImages }: LifePacingChoice): LifePacingVersion {
  return previousTag === legacyTag && hasImages ? 1 : 2;
}

/** Số ảnh nhịp dày của một phiên bản (mọi bậc), để biết còn bao nhiêu ảnh cho phần đuôi dưới trần. */
function denseImageCount(version: LifePacingVersion): number {
  let previousUntil = 0;
  return LIFE_IMAGE_PACING[version].reduce((total, tier) => {
    const count = Math.ceil((tier.until - previousUntil) / tier.imageSeconds);
    previousUntil = tier.until;
    return total + count;
  }, 0);
}

export type LifeSceneTargetInput = { seconds: number; version: LifePacingVersion };

/** Ít nhất ngần này cảnh cho mọi video, dù ngắn. */
const LIFE_MIN_SCENES = 6;
/** Mỗi ranh giới cảnh trong vùng nhịp dày có thể sinh thêm tối đa 1 ảnh lẻ — chừa chỗ để tổng không đụng trần. */
const LIFE_DENSE_BOUNDARY_ALLOWANCE = 8;

/**
 * Số cảnh đạo diễn nên chia. v1: ~1 cảnh/`LIFE_IMAGE_SECONDS` giây như cũ. v2: vùng nhịp dày giữ ~1 cảnh/`LIFE_IMAGE_SECONDS`
 * giây; phần đuôi cũng vậy nhưng không quá phần trần ảnh còn lại sau ảnh nhịp dày — chạm trần thì đuôi dài ra (cảnh ít hơn),
 * không bao giờ giãn đoạn đầu.
 */
export function lifeSceneTarget({ seconds, version }: LifeSceneTargetInput): number {
  const scenesIn = (span: number) => Math.round(span / LIFE_IMAGE_SECONDS);
  if (version === 1) return Math.min(LIFE_MAX_IMAGES, Math.max(LIFE_MIN_SCENES, scenesIn(seconds)));
  const denseSpan = Math.min(seconds, LIFE_IMAGE_PACING[version].at(-1)!.until);
  const tailBudget = LIFE_MAX_IMAGES - denseImageCount(version) - LIFE_DENSE_BOUNDARY_ALLOWANCE;
  return Math.max(LIFE_MIN_SCENES, scenesIn(denseSpan) + Math.min(scenesIn(seconds - denseSpan), tailBudget));
}

export const lifeDirectorSchema = z.object({
  cast: z.array(z.object({ name: z.string(), look: z.string() })),
  places: z.array(z.object({ name: z.string(), look: z.string() })),
  scenes: z.array(
    z.object({
      from: z.number().int().min(0),
      to: z.number().int().min(0),
      place: z.string(),
      characters: z.array(z.string()),
      shot: z.string(),
      closeUp: z.string(),
      hero: z.boolean(),
    }),
  ),
});
export type LifeDirection = z.infer<typeof lifeDirectorSchema>;

export function lifeDirectorPrompt(story: string, characterLook: string, targetScenes: number) {
  return {
    system: `Bạn là đạo diễn kiêm biên tập hình ảnh cho kênh truyện audio "chuyện đời" (Việt Nam hiện đại, khán giả chủ yếu nữ 25–45 tuổi). Bạn KHÔNG viết lại lời kể — bạn quyết mỗi đoạn lời kể lên hình bằng khung hình nào, sao cho hình luôn khớp đúng điều người nghe đang nghe. ${LIFE_LOOK_RULE}`,
    prompt: `TRUYỆN (mỗi câu có số thứ tự trong ngoặc vuông — dùng đúng số đó cho "from"/"to"):
<truyen>
${numberSentences(story)}
</truyen>

Ngoại hình nhân vật chính đã chốt (giữ nguyên): ${characterLook}

Việc 1 — "cast": mọi nhân vật có mặt trên hình, mỗi người một mô tả ngoại hình CỐ ĐỊNH bằng tiếng Anh (tuổi, dáng, mặt, tóc, quần áo thường mặc) — đúng tuổi theo truyện (truyện kể nhiều năm thì ghi tuổi theo giai đoạn chính). "name" đúng tên/cách gọi trong truyện.
Việc 2 — "places": mọi bối cảnh lặp lại (căn nhà, căn bếp, bệnh viện, bến xe…), mỗi nơi một mô tả CỐ ĐỊNH bằng tiếng Anh (kiến trúc, đồ vật, ánh sáng) để các ảnh cùng nơi trông như một.
Việc 3 — "scenes": chia truyện thành khoảng ${targetScenes} cảnh (được lệch ±20%). CẮT CẢNH ĐÚNG CHỖ TRUYỆN ĐỔI CẢNH: đổi nơi chốn, nhảy thời gian, hồi tưởng, hoặc một biến cố/cao trào cảm xúc mới. KHÔNG cắt giữa một cuộc đối thoại đang diễn ra; KHÔNG gộp hai nơi chốn vào một cảnh. Các cảnh PHỦ KÍN truyện theo thứ tự, không chồng lấn, không bỏ câu.
Mỗi cảnh:
- "place": đúng tên một nơi trong "places".
- "characters": tên những người CÓ MẶT trong khung hình (đúng tên trong "cast"); hồi tưởng thì là người trong ký ức.
- "shot": prompt ảnh tiếng Anh cho khoảnh khắc ĐẮT NHẤT của cảnh — hành động cụ thể, biểu cảm, đồ vật quan trọng, góc máy điện ảnh. Đúng thời điểm trong truyện (đêm/ngày, mùa, tuổi nhân vật). KHÔNG nhắc lại ngoại hình nhân vật/bối cảnh (code tự ghép từ cast/places), KHÔNG chữ trên hình.
- "closeUp": prompt ảnh tiếng Anh thứ hai của CÙNG cảnh nhưng cận cảnh khác (gương mặt, đôi tay, đồ vật mang ý nghĩa) — dùng khi cảnh dài cần đổi khung.
- "hero": true nếu nhân vật chính có trong khung hình.`,
  };
}

/** Gọi AI đạo diễn (task "story" — model viết tốt nhất: đọc hiểu cả truyện dài). */
export async function directLifeStory(ai: TextProvider, story: string, characterLook: string, targetScenes: number): Promise<LifeDirection> {
  const request = lifeDirectorPrompt(story, characterLook, targetScenes);
  const lessons = await lessonsFor({ role: "director", channel: "chuyen-doi" });
  const direction = await ai.generateJson({
    ...request,
    system: withCrewLessons({ text: request.system, lessons }),
    schema: lifeDirectorSchema,
    temperature: 0.4,
    task: "story",
    role: "director",
    maxOutputTokens: 32_000,
  });
  return { ...direction, scenes: [...direction.scenes].sort((a, b) => a.from - b.from) };
}

export type LifeScene = { start: number; end: number; text: string };
export type LifeScenePrompt = { prompt: string; action: boolean; hero: boolean };

const lookOf = (list: { name: string; look: string }[], name: string) => list.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase())?.look;

/** Ghép prompt hoàn chỉnh: khung hình + ngoại hình CỐ ĐỊNH của người có mặt + bối cảnh CỐ ĐỊNH + phong cách kênh. */
export function composeLifePrompt(d: LifeDirection, scene: LifeDirection["scenes"][number], frame: string): string {
  const people = scene.characters.map((name) => lookOf(d.cast, name)).filter(Boolean);
  const place = lookOf(d.places, scene.place);
  return [frame, people.length ? `People: ${people.join("; ")}` : "", place ? `Setting: ${place}` : "", LIFE_ART_STYLE].filter(Boolean).join(". ");
}

/** Đầu vào chia cảnh; `denseOpening` (mặc định bật) = nhịp ảnh dày theo bảng `LIFE_IMAGE_PACING[pacingVersion]` (mặc định v1). */
export type LifeScenesInput = { direction: LifeDirection; story: string; cues: Cue[]; seconds: number; maxImages: number; denseOpening?: boolean; pacingVersion?: LifePacingVersion };

/**
 * Cảnh của đạo diễn → khúc có mốc giây theo giọng đọc + prompt từng ảnh. Cảnh nối liền từ 0 tới hết giọng; cảnh quá ngắn nhập
 * vào cảnh trước; cảnh quá dài tách đôi (nửa sau dùng `closeUp` — đổi khung chứ không lặp ảnh); trong LIFE_OPENING_DENSE_SECONDS đầu
 * mỗi ảnh ≤ ~LIFE_OPENING_IMAGE_SECONDS giây (luân phiên khung); trần `maxImages` (lượt vẽ có hạn, gộp phần sau trước).
 */
export function lifeScenesFromDirection(o: LifeScenesInput): { scenes: LifeScene[]; prompts: LifeScenePrompt[] } {
  const { direction: d, story, cues, seconds, maxImages, denseOpening = true, pacingVersion = 1 } = o;
  const times = sentenceTimes(cues, seconds);
  const lines = sentences(story);
  const at = (i: number) => times[Math.min(Math.max(0, i), times.length - 1)]?.start ?? 0;
  const ordered = d.scenes.filter((sc, i, all) => i === 0 || sc.from > all[i - 1].from);
  type Slot = { start: number; end: number; scene: LifeDirection["scenes"][number]; closeUp: boolean; dense?: boolean };
  let slots: Slot[] = ordered.map((scene, i) => ({ start: i === 0 ? 0 : at(scene.from), end: i === ordered.length - 1 ? seconds : at(ordered[i + 1].from), scene, closeUp: false }));
  slots = slots.reduce<Slot[]>((acc, slot) => {
    const previous = acc.at(-1);
    if (previous && slot.end - slot.start < LIFE_SCENE_MIN_SECONDS) previous.end = slot.end;
    else acc.push({ ...slot });
    return acc;
  }, []);
  slots = slots.flatMap((slot) => {
    if (slot.end - slot.start <= LIFE_SCENE_MAX_SECONDS) return [slot];
    const middle = (slot.start + slot.end) / 2;
    return [{ ...slot, end: middle }, { ...slot, start: middle, closeUp: true }];
  });
  if (denseOpening) slots = slots.flatMap((slot) => densifyByPacing(slot, LIFE_IMAGE_PACING[pacingVersion]));
  while (slots.length > maxImages) {
    // Gộp cặp liền nhau ngắn nhất (ưu tiên nửa cận cảnh vào nửa chính của cùng cảnh); nhịp dày ở mở đầu chỉ bị gộp khi hết cách khác.
    const loose = (i: number) => !slots[i].dense && !slots[i - 1].dense;
    const candidates = slots.map((_, i) => i).filter((i) => i > 0);
    const pool = candidates.some(loose) ? candidates.filter(loose) : candidates;
    const best = pool.reduce((b, i) => (slots[i].end - slots[i - 1].start < slots[b].end - slots[b - 1].start ? i : b));
    slots[best - 1].end = slots[best].end;
    slots.splice(best, 1);
  }
  return {
    scenes: slots.map((slot) => ({ start: slot.start, end: slot.end, text: lines.slice(slot.scene.from, slot.scene.to + 1).join(" ") })),
    prompts: slots.map((slot) => ({ prompt: composeLifePrompt(d, slot.scene, slot.closeUp ? slot.scene.closeUp : slot.scene.shot), action: false, hero: slot.scene.hero })),
  };
}

type PacingRegion = { start: number; end: number; imageSeconds: number };

type PacingRegionsInput = { start: number; denseEnd: number; pacing: readonly PacingTier[] };

/** Chia phần dày của khoảng `[slot.start, denseEnd]` theo từng bậc nhịp; vùng ngắn hơn một cảnh tối thiểu nhập vào vùng kề (không để ảnh chớp nhoáng). */
function pacingRegions({ start, denseEnd, pacing }: PacingRegionsInput): PacingRegion[] {
  const regions: PacingRegion[] = [];
  let tierStart = 0;
  pacing.forEach((tier, index) => {
    const isLast = index === pacing.length - 1;
    const regionStart = Math.max(start, tierStart);
    const regionEnd = isLast ? denseEnd : Math.min(denseEnd, tier.until);
    tierStart = tier.until;
    if (regionEnd - regionStart <= 0) return;
    const previous = regions.at(-1);
    if (previous && regionEnd - regionStart < LIFE_SCENE_MIN_SECONDS) previous.end = regionEnd;
    else regions.push({ start: regionStart, end: regionEnd, imageSeconds: tier.imageSeconds });
  });
  const [first, second] = regions;
  if (first && second && first.end - first.start < LIFE_SCENE_MIN_SECONDS) {
    second.start = first.start;
    regions.shift();
  }
  return regions;
}

/**
 * Phần của khoảng nằm trong các bậc nhịp `pacing` (mặc định v1: 120 giây đầu) được cắt đều thành các ảnh ≤ imageSeconds của bậc
 * (luân phiên shot / closeUp); phần sau bậc cuối giữ nguyên một ảnh như cũ. Khoảng đã ngắn sẵn hoặc nằm ngoài mốc thì không đổi.
 */
export function densifyByPacing<T extends { start: number; end: number; closeUp: boolean; dense?: boolean }>(slot: T, pacing: readonly PacingTier[] = LIFE_IMAGE_PACING[1]): T[] {
  const lastUntil = pacing.at(-1)!.until;
  // Phần dư sau mốc cuối ngắn hơn một cảnh tối thiểu thì kéo nhịp dày tới hết khoảng (không để lại ảnh chớp nhoáng).
  const rest = slot.end - lastUntil;
  const denseEnd = rest > 0 && rest < LIFE_SCENE_MIN_SECONDS ? slot.end : Math.min(slot.end, lastUntil);
  const regions = pacingRegions({ start: slot.start, denseEnd, pacing });
  const [onlyRegion] = regions;
  if (!onlyRegion || (regions.length === 1 && onlyRegion.end - onlyRegion.start <= onlyRegion.imageSeconds)) return [slot];
  const pieces = regions.flatMap((region) => {
    const count = Math.ceil((region.end - region.start) / region.imageSeconds);
    const step = (region.end - region.start) / count;
    return Array.from({ length: count }, (_, k) => ({ start: region.start + k * step, end: k === count - 1 ? region.end : region.start + (k + 1) * step }));
  });
  const out: T[] = pieces.map((piece, k) => ({
    ...slot,
    ...piece,
    // Khung đầu giữ như đạo diễn chọn; các ảnh kế tiếp đổi khung luân phiên.
    closeUp: (k % 2 === 1) !== slot.closeUp,
    dense: true,
  }));
  return slot.end - denseEnd > 0 ? [...out, { ...slot, start: denseEnd }] : out;
}
