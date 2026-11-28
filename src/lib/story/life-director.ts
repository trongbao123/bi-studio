// Đạo diễn chuyện đời: AI đọc CẢ truyện, chia cảnh đúng chỗ truyện đổi cảnh (nơi chốn / thời gian / nhịp cảm xúc), giữ bảng
// nhân vật + bối cảnh cố định cho mọi prompt ảnh. Thay cho cách cũ: cắt giọng đọc thành N khúc dài bằng nhau rồi để model rẻ
// viết prompt từng lô 20 khúc (28/11/2026 chủ kênh: "cảnh chuyển không hợp lý — đạo diễn với edit là ai").
import { z } from "zod";
import { sentences, type Cue } from "@/../pipeline/text";
import type { TextProvider } from "@/lib/ai/types";
import { numberSentences, sentenceTimes } from "./storyboard";
import { LIFE_ART_STYLE, LIFE_LOOK_RULE } from "./life";

/** Một ảnh không nên ở lại quá lâu (người xem mỏi mắt) — cảnh dài hơn thì tách thành nhiều góc máy. */
export const LIFE_SCENE_MAX_SECONDS = 120;
/** Cảnh ngắn hơn thế nhập vào cảnh trước (ảnh chớp nhoáng gây giật, tốn lượt vẽ). */
export const LIFE_SCENE_MIN_SECONDS = 15;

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
    system: `Bạn là đạo diễn kiêm biên tập hình ảnh cho kênh truyện audio "chuyện đời" (Việt Nam hiện đại, khán giả 35–60 tuổi). Bạn KHÔNG viết lại lời kể — bạn quyết mỗi đoạn lời kể lên hình bằng khung hình nào, sao cho hình luôn khớp đúng điều người nghe đang nghe. ${LIFE_LOOK_RULE}`,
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
  const direction = await ai.generateJson({
    ...lifeDirectorPrompt(story, characterLook, targetScenes),
    schema: lifeDirectorSchema,
    temperature: 0.4,
    task: "story",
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

/**
 * Cảnh của đạo diễn → khúc có mốc giây theo giọng đọc + prompt từng ảnh. Cảnh nối liền từ 0 tới hết giọng; cảnh quá ngắn nhập
 * vào cảnh trước; cảnh quá dài tách đôi (nửa sau dùng `closeUp` — đổi khung chứ không lặp ảnh); trần `maxImages` (lượt vẽ có hạn).
 */
export function lifeScenesFromDirection(o: { direction: LifeDirection; story: string; cues: Cue[]; seconds: number; maxImages: number }): { scenes: LifeScene[]; prompts: LifeScenePrompt[] } {
  const { direction: d, story, cues, seconds, maxImages } = o;
  const times = sentenceTimes(cues, seconds);
  const lines = sentences(story);
  const at = (i: number) => times[Math.min(Math.max(0, i), times.length - 1)]?.start ?? 0;
  const ordered = d.scenes.filter((sc, i, all) => i === 0 || sc.from > all[i - 1].from);
  type Slot = { start: number; end: number; scene: LifeDirection["scenes"][number]; closeUp: boolean };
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
  while (slots.length > maxImages) {
    // Gộp cặp liền nhau ngắn nhất (ưu tiên nửa cận cảnh vào nửa chính của cùng cảnh).
    let best = 1;
    for (let i = 1; i < slots.length; i++) if (slots[i].end - slots[i - 1].start < slots[best].end - slots[best - 1].start) best = i;
    slots[best - 1].end = slots[best].end;
    slots.splice(best, 1);
  }
  return {
    scenes: slots.map((slot) => ({ start: slot.start, end: slot.end, text: lines.slice(slot.scene.from, slot.scene.to + 1).join(" ") })),
    prompts: slots.map((slot) => ({ prompt: composeLifePrompt(d, slot.scene, slot.closeUp ? slot.scene.closeUp : slot.scene.shot), action: false, hero: slot.scene.hero })),
  };
}
