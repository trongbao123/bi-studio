// Làm lại thumbnail chuyện đời (chưa hoặc đã lên YouTube): AI viết lại chữ + 3 prompt ảnh từ truyện thật, vẽ lại, thay thumb-a/b/c + thumbnail.jpg.
// CLI: render.ts "lifethumbs:<videoId>". Không đụng video; vẽ ảnh bằng drawImage (Codex trên runner).
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";
import { LIFE_ELDER_ASSET_LOCK_NAMESPACE } from "@/lib/story/constants/life-elder-rewrite.constant";
import { chapters, series, videos, type VideoMeta } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { loadSecrets } from "@/lib/secrets";
import { getLifeMetaPlaybook, nearestLifeMetaExamples } from "@/lib/story/life-meta-playbook";
import { lifeElderNarrator } from "@/lib/story/life-elder";
import { isLifeStory } from "@/lib/story/life";
import { lifeThumbTextRule, lifeThumbCastField, lifeThumbPromptA, lifeThumbPromptB, lifeThumbPromptC } from "@/lib/story/life-thumb";
import { accessToken, channelOfVideo, getYoutubeAuth, loadLifeMetadataChannel } from "@/lib/youtube";
import { ensureRelease, uploadAsset } from "./release";
import { Tracker } from "./progress";
import { lifeThumbnails } from "./render";
import { DEFAULT_THUMB, PRIMARY_THUMB_FILE, THUMB_IDS, thumbFile } from "./thumb-plan";
import { chooseThumbnail, setThumbnail } from "./youtube";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { LIFE_THUMB_SENTENCE_FIELD, LIFE_CAPTION_FIELDS, LIFE_CAPTION_GENERATION_SYSTEM, LIFE_THUMBNAIL_EDITOR_ROLE } from "@/lib/story/constants/life-publication.constant";
import { auditLifePublication, lifePublicationCopyOf, type LifePublicationCopy } from "./life-publication-audit";
import { FACT_FIX_ROUNDS } from "@/lib/story/fact-check";
import { LifePublicationAuditScope } from "@/lib/story/enums/LifePublicationAuditScope.enum";
import { elderThumbnailCaptionIssues, lifeThumbnailCaptionIssues } from "./life-thumb-overlay";

/** Schema chữ + prompt ảnh thumbnail chuyện đời; mô tả trường lấy từ kho prompt nên dựng lúc gọi. */
export function lifeRethumbSchema(captionRule = LIFE_THUMB_SENTENCE_FIELD) {
  const schema = z.object({
    thumbnailCast: z.string().describe(lifeThumbCastField()),
    thumbnailText: z.string().describe(`Phương án B. ${captionRule}`),
    thumbnailTextConfront: z.string().describe(`Phương án A. ${captionRule}`),
    thumbnailTextReversal: z.string().describe(`Phương án C. ${captionRule}`),
    thumbnailPrompt: z.string().describe(lifeThumbPromptB()),
    thumbnailPromptConfront: z.string().describe(lifeThumbPromptA()),
    thumbnailPromptReversal: z.string().describe(lifeThumbPromptC()),
    characterLook: z.string().describe(promptText(PipelinePromptKey.MetaLifeRethumbCharacterLook)),
  });

  return schema;
}

/** Bằng chứng và ngữ cảnh của một lượt viết lại chữ/ảnh, chưa gây side effect phát hành. */
interface LifeRethumbGeneration {
  /** Định dạng chữ của chương, dùng chung cho schema và bước kiểm. */
  elderAudience: boolean;
  /** Prompt viết ảnh và chữ từ truyện. */
  request: { system: string; prompt: string };
  /** Chỉ nội dung đã kể xác nhận sự việc. */
  story: string;
  /** Tiêu đề cũ chỉ gợi đề tài ảnh, không đưa vào phạm vi kiểm định. */
  existing: Pick<VideoMeta, "title">;
  /** Bài học biên tập vai SEO. */
  lessons: Awaited<ReturnType<typeof lessonsFor>>;
}

/** Viết và kiểm định đủ bộ chữ trước khi cho phép vẽ hoặc thay asset. */
async function generateAuditedLifeRethumb({ request, story, existing, lessons, elderAudience }: LifeRethumbGeneration) {
  const captionRule = elderAudience ? lifeThumbTextRule() : LIFE_THUMB_SENTENCE_FIELD;
  const text = [request.system, captionRule].join("\n");
  const system = withCrewLessons({ text, lessons });
  const schema = lifeRethumbSchema(captionRule);
  const validateCaption = elderAudience ? elderThumbnailCaptionIssues : lifeThumbnailCaptionIssues;
  const notes: string[] = [];
  const attemptedCopies: Partial<LifePublicationCopy>[] = [];
  for (let attempt = 0; attempt <= FACT_FIX_ROUNDS; attempt += 1) {
    const correction = notes.length ? `Viết lại bản công khai trước theo lỗi kiểm định:\n${JSON.stringify({ previousFinalCopy: attemptedCopies.at(-1), issues: notes })}` : "";
    const prompt = [request.prompt, correction].filter(Boolean).join("\n\n");
    /** clean-scan-allow: job-coverage.test.ts requires the AiJobId literal at each provider call. */
    const generated = await textProvider().generateJson({ system, prompt, schema, temperature: 0.8, tier: "quality", job: "seo" });
    const finalCopy = lifePublicationCopyOf({ draft: generated, fields: LIFE_CAPTION_FIELDS });
    attemptedCopies.push(finalCopy);
    const captions = [generated.thumbnailText, generated.thumbnailTextConfront, generated.thumbnailTextReversal];
    const captionIssues = captions.flatMap(validateCaption);
    const auditIssues = await auditLifePublication({ story, draft: finalCopy, fields: LIFE_CAPTION_FIELDS, thematicContextTitle: existing.title });
    notes.splice(0, notes.length, ...captionIssues, ...auditIssues);
    if (!notes.length) {
      const audited = { ...generated, lifePublicationAudit: { status: "passed" as const, scope: LifePublicationAuditScope.Captions } };

      return audited;
    }
  }

  throw new Error(`Thumbnail chưa đạt sau ${FACT_FIX_ROUNDS} lượt sửa: ${notes.join(" ")}`);
}

/** Làm lại đủ bộ thumbnail đã kiểm, rồi mới thay các asset và metadata. */
export async function lifeRethumb(videoId: number) {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_ASSET_LOCK_NAMESPACE},chapter_id) from videos where id=${videoId}`);
    const frozen = await connection.execute(sql`select 1 from life_elder_rewrites rewrite,
      lateral jsonb_array_elements(coalesce(rewrite.source->'videos','[]'::jsonb)) original
      where (original->>'id')::int=${videoId} limit 1`);
    if (frozen.length) {
      throw new Error("Video gốc đã đóng băng để khôi phục; không thay thumbnail.");
    }

    const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
    if (!v?.meta) throw new Error(`Video #${videoId} chưa có meta.`);
    if (v.meta.slimRewriting) {
      throw new Error("Video đang giữ hoặc đã đóng băng; không thay thumbnail.");
    }

    await loadSecrets(true);
    const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
    const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
    if (!isLifeStory(s)) throw new Error(`Video #${videoId} không phải chuyện đời.`);

    const narrator = lifeElderNarrator(c);
    const dir = path.resolve(`.render/lifethumbs-${videoId}`);
    await mkdir(dir, { recursive: true });
    const cachedFiles = await readdir(dir);
    const oldThumbnailNames = cachedFiles.filter(file => /^thumb-.*\.jpg$/.test(file));
    const removals = oldThumbnailNames.map(file => rm(path.join(dir, file), { force: true }));
    await Promise.all(removals);

    const existingMeta = v.meta;
    const playbook = await getLifeMetaPlaybook();
    const thumbnailRules = playbook.thumbnailRules;
    const styleExamples = nearestLifeMetaExamples({ playbook, topic: c.content });
    const prompt = JSON.stringify({ sourceStory: c.content, thematicContextTitle: existingMeta.title, characterLook: existingMeta.characterLook, thumbnailRules, styleExamples });
    const request = { system: LIFE_CAPTION_GENERATION_SYSTEM, prompt };
    const lessons = await lessonsFor({ role: LIFE_THUMBNAIL_EDITOR_ROLE, channel: s.channel });
    const m = await generateAuditedLifeRethumb({ request, story: c.content, existing: existingMeta, lessons, elderAudience: Boolean(c.elderProfile) });
    console.log(`Chữ thumbnail: A="${m.thumbnailTextConfront}" B="${m.thumbnailText}" C="${m.thumbnailTextReversal}"\nNhân vật: ${m.thumbnailCast}`);

    const channel = narrator ? await loadLifeMetadataChannel(s.channel) : undefined;
    const channelName = channel?.name;
    const thumbs = await lifeThumbnails({ dir, m, narrator, channelName, number: c.number, title: v.meta.title, thumbnailRules, log: (t) => console.warn(`⚠ ${t}`) });
    const completedIds = thumbs.map(thumb => thumb.id);
    const renderedIds = new Set(completedIds);
    const completeSet = THUMB_IDS.every(id => renderedIds.has(id));
    if (!completeSet) {
      throw new Error("Chưa vẽ đủ ba thumbnail đã kiểm định; không thể thay bộ ảnh.");
    }

    const releaseId = await ensureRelease(videoId, false);
    for (const t of thumbs) await uploadAsset(videoId, releaseId, t.file, thumbFile(t.id));

    const ytId = v.youtubeVideoId;
    const track = new Tracker(videoId, v.progress);
    const picked = ytId ? await chooseThumbnail(videoId, ytId, v.meta.title, thumbs, track) : null;
    const chosenId = picked?.scores.chosen ?? DEFAULT_THUMB;
    const selected = thumbs.find((thumb) => thumb.id === chosenId) ?? thumbs[0];
    const primary = selected.file;
    const posted = path.join(dir, PRIMARY_THUMB_FILE);
    if (primary !== posted) await copyFile(primary, posted);
    if (ytId) {
      const auth = await getYoutubeAuth(await channelOfVideo(videoId));
      if (!auth) throw new Error("Chưa kết nối YouTube.");

      await setThumbnail(await accessToken(auth.refreshToken), ytId, posted);
    }
    await uploadAsset(videoId, releaseId, posted, PRIMARY_THUMB_FILE);
    const thumbScores = picked?.scores ?? v.meta.thumbScores;
    const thumbnailPatch = { thumbnailText: m.thumbnailText, thumbnailTextConfront: m.thumbnailTextConfront, thumbnailTextReversal: m.thumbnailTextReversal, lifePublicationAudit: m.lifePublicationAudit, thumbScores };
    const patch = JSON.stringify(thumbnailPatch);
    await db().update(videos).set({ meta: sql`coalesce(${videos.meta},'{}'::jsonb)||${patch}::jsonb` }).where(eq(videos.id, videoId));
    console.log(`✔ Thumbnail chuyện đời #${videoId}: ${thumbs.map((t) => t.id.toUpperCase()).join("/")}${picked ? ` — đã đặt ${picked.scores.chosen.toUpperCase()}` : " — chờ đăng (thumbnail.jpg = mặc định)"}`);
  });
}
