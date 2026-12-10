// architectdry:<chapterId|latest> — chạy thử THẬT Story Architect (2 lượt) + Script Doctor trên một truyện chuyện đời có sẵn, CHỈ ĐỌC
// DB (không lưu hồ sơ, không đổi chương). Dùng để kiểm chứng model thật trả được hồ sơ hợp lệ trước khi bật cho truyện mới.
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { LIFE_GENRE } from "@/lib/story/life";
import { lifeBiblePrompt, lifeBibleSourceKey, lifeBibleText, lifeDirectionsPrompt, lifeDirectionsSchema, lifeStoryBibleSchema, pickLifeDirection } from "@/lib/story/life-bible";
import { critiqueLifeScript } from "@/lib/story/life-doctor";

/** Chương chuyện đời đã có nội dung: theo id, hoặc chương sửa gần nhất khi `arg` = "latest". */
async function pickChapter(arg: string) {
  const byId = arg === "latest" ? undefined : eq(chapters.id, Number(arg));
  const [chapter] = await db()
    .select({ id: chapters.id, number: chapters.number, title: chapters.title, outline: chapters.outline, content: chapters.content })
    .from(chapters)
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(series.genre, LIFE_GENRE), ne(chapters.content, ""), byId))
    .orderBy(desc(chapters.updatedAt))
    .limit(1);
  if (!chapter) throw new Error(`Không thấy chương chuyện đời có nội dung (${arg}).`);
  return chapter;
}

const MS_PER_SECOND = 1000;
const seconds = (since: number) => `${((Date.now() - since) / MS_PER_SECOND).toFixed(0)}s`;

/** In ra 5 hướng + điểm, hướng được chọn, toàn văn hồ sơ, và kết quả Doctor chấm kịch bản hiện có (không hồ sơ). */
export async function architectDryRun(arg: string): Promise<void> {
  const chapter = await pickChapter(arg);
  console.log(`Chương #${chapter.id} số ${chapter.number}: ${chapter.title} (${chapter.content.split(/\s+/).length} từ)`);
  const ai = textProvider();
  const overrides = await loadCrewOverrides();
  const architectInput = { title: chapter.title, outline: chapter.outline, number: chapter.number };
  const common = { routes: crewRoutes("story-architect", overrides), role: "story-architect", tier: "quality", task: "story" } as const;

  let startedAt = Date.now();
  const { directions } = await ai.generateJson({ ...lifeDirectionsPrompt(architectInput), ...common, schema: lifeDirectionsSchema, temperature: 0.9, maxOutputTokens: 6000 });
  console.log(`\n[Architect lượt 1] ${seconds(startedAt)} model=${ai.lastModel}`);
  directions.forEach((direction, i) => console.log(`  ${i + 1}. ${JSON.stringify(direction.scores)} — ${direction.logline}`));
  const picked = pickLifeDirection(directions);
  console.log(`  → chọn hướng ${picked.index + 1} (tổng ${picked.total})`);

  startedAt = Date.now();
  const draft = await ai.generateJson({ ...lifeBiblePrompt({ ...architectInput, direction: picked.direction }), ...common, schema: lifeStoryBibleSchema, temperature: 0.6, maxOutputTokens: 12000 });
  const bibleText = lifeBibleText({ ...draft, sourceKey: lifeBibleSourceKey(chapter.title, chapter.outline) });
  console.log(`\n[Architect lượt 2] ${seconds(startedAt)} model=${ai.lastModel} — ${draft.characters.length} nhân vật, ${draft.twists.length} bước ngoặt, ${draft.acts.length} hồi, ${bibleText.length} ký tự`);
  console.log(`\n===== HỒ SƠ TRUYỆN =====\n${bibleText}\n========================`);

  startedAt = Date.now();
  const doctor = await critiqueLifeScript(ai, { text: chapter.content, routes: crewRoutes("critic", overrides) });
  console.log(`\n[Script Doctor — kịch bản hiện có, không hồ sơ] ${seconds(startedAt)} model=${ai.lastModel}`);
  console.log(`  điểm ${doctor.score}/100 ${JSON.stringify(doctor.breakdown)}`);
  doctor.reasons.forEach((reason) => console.log(`  - ${reason}`));
  console.log(`  ${doctor.issues.length} góp ý theo đoạn, trong đó câu sáo: ${doctor.issues.filter((issue) => issue.note.startsWith("[sáo]")).length}`);
}
