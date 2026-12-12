// architectdry:<chapterId|latest> — chạy thử THẬT Story Architect (2 lượt) + Script Doctor trên một truyện chuyện đời có sẵn. KHÔNG lưu
// hồ sơ, không đổi chương/video; chỉ ghi 2 dòng crew_jobs (tóm tắt mở đầu "[Chạy thử]") gắn video của chương để chủ kênh xem trên Studio.
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import type { TextProvider } from "@/lib/ai/types";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { LIFE_GENRE } from "@/lib/story/life";
import { draftLifeStoryBible } from "@/lib/story/life-architect";
import { lifeArchitectJobOutput, lifeBibleSourceKey, lifeBibleText } from "@/lib/story/life-bible";
import { critiqueLifeScript } from "@/lib/story/life-doctor";
import { runLifeOutlineDoctorRounds } from "@/lib/story/life-outline-rounds";
import { CrewRecorder, runUrl, type CrewJobCtx } from "./crew";
import { parseDoctorScoreArg } from "./doctor-score-arg";

const MS_PER_SECOND = 1000;
const DRY_RUN_TAG = "[Chạy thử]";

type DryRunChapter = { id: number; number: number; title: string; outline: string; content: string };

/** Chương chuyện đời đã có nội dung: theo id, hoặc chương sửa gần nhất khi `arg` = "latest". */
async function pickChapter(arg: string): Promise<DryRunChapter> {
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

/** Video mới nhất của chương (để job hiện ở trang video trên Studio); chương chưa có video thì job chỉ gắn chương. */
async function latestVideoId(chapterId: number): Promise<number | undefined> {
  const [video] = await db().select({ id: videos.id }).from(videos).where(eq(videos.chapterId, chapterId)).orderBy(desc(videos.id)).limit(1);
  return video?.id;
}

const seconds = (since: number) => `${((Date.now() - since) / MS_PER_SECOND).toFixed(0)}s`;

/** Đầu vào một lượt chạy thử: chương, AI, nơi ghi job và ngữ cảnh job. */
type DryRunStep = { chapter: DryRunChapter; ai: TextProvider; recorder: CrewRecorder; ctx: CrewJobCtx };

/** Architect 2 lượt thật + vòng chấm/sửa dàn ý (in điểm từng lượt, ghi job outline-doctor) → ghi job story-architect (5 hướng + hồ sơ tốt nhất). Lỗi Architect thì ghi job thất bại và ném lại. */
async function runArchitect({ chapter, ai, recorder, ctx }: DryRunStep): Promise<void> {
  const job = await recorder.start("story-architect", ctx);
  try {
    const startedAt = Date.now();
    const { directions, picked, draft, story } = await draftLifeStoryBible({ chapter, ai });
    const outline = await runLifeOutlineDoctorRounds({ draft, story, ai, recorder, ctx, summaryTag: DRY_RUN_TAG });
    console.log(`[Outline Doctor] điểm từng lượt chấm: ${outline.scoreHistory.join(" → ") || "—"} · giữ bản ${outline.score ?? "chưa chấm"}/100 · ${outline.ending}`);
    const bible = { ...outline.bible, sourceKey: lifeBibleSourceKey(chapter.title, chapter.outline) };
    console.log(`[Architect 2 lượt] ${seconds(startedAt)} model=${ai.lastModel} → chọn hướng ${picked.index + 1} (tổng ${picked.total})
===== HỒ SƠ TRUYỆN =====
${lifeBibleText(bible)}
========================`);
    await job.done({
      summary: `${DRY_RUN_TAG} Chọn hướng ${picked.index + 1}/${directions.length} (tổng ${picked.total}); hồ sơ ${bible.acts.length} hồi, ${bible.twists.length} bước ngoặt, ${bible.characters.length} nhân vật; dàn ý ${outline.score ?? "chưa chấm"}/100 — KHÔNG lưu vào chương`,
      output: lifeArchitectJobOutput({ directions, picked, bible, outline: { revised: outline.bible !== draft, score: outline.score, scoreHistory: outline.scoreHistory, ending: outline.ending } }),
      model: ai.lastModel,
    });
  } catch (e) {
    await job.fail(e);
    throw e;
  }
}

/** Script Doctor chấm kịch bản hiện có (không hồ sơ) → ghi job critic. Lỗi (vd hết lượt) chỉ ghi job thất bại, không ném. */
async function runDoctor({ chapter, ai, recorder, ctx }: DryRunStep): Promise<void> {
  const job = await recorder.start("critic", ctx);
  try {
    const startedAt = Date.now();
    const doctor = await critiqueLifeScript(ai, { text: chapter.content, routes: crewRoutes("critic", await loadCrewOverrides()) });
    console.log(`[Script Doctor] ${seconds(startedAt)} model=${ai.lastModel} — ${doctor.score}/100 ${JSON.stringify(doctor.breakdown)}`);
    await job.done({ summary: `${DRY_RUN_TAG} Script Doctor chấm kịch bản hiện có: ${doctor.score}/100, ${doctor.issues.length} góp ý`, score: doctor.score, model: ai.lastModel, output: doctor });
  } catch (e) {
    console.warn("⚠ Script Doctor không chấm được:", e instanceof Error ? e.message.slice(0, 300) : e);
    await job.fail(e);
  }
}

/** Chạy thử Architect + Doctor trên một truyện có sẵn; kết quả xem ở Studio → Phát triển nội dung (và trang video của chương). */
export async function architectDryRun(arg: string): Promise<void> {
  const chapter = await pickChapter(arg);
  const ctx: CrewJobCtx = { chapterId: chapter.id, videoId: await latestVideoId(chapter.id), runUrl: runUrl() };
  console.log(`Chương #${chapter.id} số ${chapter.number}: ${chapter.title} (${chapter.content.split(/\s+/).length} từ), video #${ctx.videoId ?? "—"}`);
  const step: DryRunStep = { chapter, ai: textProvider(), recorder: new CrewRecorder(), ctx };
  await runArchitect(step);
  await runDoctor(step);
}

/** `doctorscore:<id>[+<id>…]` — chỉ chấm Script Doctor từng truyện (ghi job critic để xem trên Studio), không chạy Architect, không sửa truyện. */
export async function doctorScore(arg: string): Promise<void> {
  const ai = textProvider();
  const recorder = new CrewRecorder();
  for (const id of parseDoctorScoreArg(arg)) {
    const chapter = await pickChapter(String(id));
    const ctx: CrewJobCtx = { chapterId: chapter.id, videoId: await latestVideoId(chapter.id), runUrl: runUrl() };
    console.log(`Chương #${chapter.id}: ${chapter.title} (${chapter.content.split(/\s+/).length} từ), video #${ctx.videoId ?? "—"}`);
    await runDoctor({ chapter, ai, recorder, ctx });
  }
}
