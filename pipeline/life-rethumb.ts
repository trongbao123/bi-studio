// Làm lại thumbnail chuyện đời (chưa hoặc đã lên YouTube): AI viết lại chữ + 3 prompt ảnh từ truyện thật, vẽ lại, thay thumb-a/b/c + thumbnail.jpg.
// CLI: render.ts "lifethumbs:<videoId>". Không đụng video; vẽ ảnh bằng drawImage (Codex trên runner).
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { loadSecrets } from "@/lib/secrets";
import { isLifeStory, lifeThumbTextRule } from "@/lib/story/life";
import { keepPromiseThumbTexts, lifePromiseBlock, lifePromiseOf, offPromiseThumbTexts } from "@/lib/story/life-promise";
import { fixMetaThumbNumbers, lifeThumbCastField, lifeThumbPromptA, lifeThumbPromptB, lifeThumbPromptC, lifeThumbRequest, thumbNumbersOk, type LifeThumbFacts } from "@/lib/story/life-thumb";
import { accessToken, channelOfVideo, getYoutubeAuth } from "@/lib/youtube";
import { ensureRelease, uploadAsset } from "./release";
import { Tracker } from "./progress";
import { lifeThumbnails } from "./render";
import { DEFAULT_THUMB, thumbFile } from "./thumb-plan";
import { chooseThumbnail, setThumbnail } from "./youtube";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Schema chữ + prompt ảnh thumbnail chuyện đời; mô tả trường lấy từ kho prompt nên dựng lúc gọi. */
export function lifeRethumbSchema() {
  const schema = z.object({
    thumbnailCast: z.string().describe(lifeThumbCastField()),
    thumbnailText: z.string().describe(promptText(PipelinePromptKey.MetaLifeRethumbThumbTextB, { lifeThumbTextRule: lifeThumbTextRule() })),
    thumbnailTextConfront: z.string().describe(promptText(PipelinePromptKey.MetaLifeRethumbThumbTextA, { lifeThumbTextRule: lifeThumbTextRule() })),
    thumbnailTextReversal: z.string().describe(promptText(PipelinePromptKey.MetaLifeRethumbThumbTextC, { lifeThumbTextRule: lifeThumbTextRule() })),
    thumbnailPrompt: z.string().describe(lifeThumbPromptB()),
    thumbnailPromptConfront: z.string().describe(lifeThumbPromptA()),
    thumbnailPromptReversal: z.string().describe(lifeThumbPromptC()),
    characterLook: z.string().describe(promptText(PipelinePromptKey.MetaLifeRethumbCharacterLook)),
  });

  return schema;
}

export async function lifeRethumb(videoId: number) {
  await loadSecrets(true);
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v?.meta) throw new Error(`Video #${videoId} chưa có meta.`);
  const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  if (!isLifeStory(s)) throw new Error(`Video #${videoId} không phải chuyện đời.`);
  const dir = path.resolve(`.render/lifethumbs-${videoId}`);
  await mkdir(dir, { recursive: true });
  // drawOnce bỏ qua ảnh nguồn đã có → xoá ảnh cũ để lượt này vẽ lại thật.
  await Promise.all((await readdir(dir)).filter((f) => /^thumb-.*\.jpg$/.test(f)).map((f) => rm(path.join(dir, f), { force: true })));

  const promise = lifePromiseOf(c);
  const request = lifeThumbRequest({ channel: s.title, videoTitle: v.meta.title, chapterTitle: c.title, outline: c.outline, summary: c.summary, content: c.content, characterLook: v.meta.characterLook, textRule: lifeThumbTextRule(), promiseBlock: lifePromiseBlock(promise) });
  const lessons = await lessonsFor({ role: "seo", channel: s.channel });
  const system = withCrewLessons({ text: request.system, lessons });
  const schema = lifeRethumbSchema();
  // clean-scan-allow: test job-coverage quét khai báo job dạng chuỗi tại nơi gọi AI
  const generate = (prompt: string) => textProvider().generateJson({ system, prompt, schema, temperature: 0.8, tier: "quality", job: "seo" });
  const facts: LifeThumbFacts = { title: v.meta.title, chapterTitle: c.title, outline: c.outline };
  const first = await generate(request.prompt);
  const numberNote = promptText(PipelinePromptKey.MetaThumbNumberNote);
  const numbered = thumbNumbersOk(first, facts) ? first : await generate(`${request.prompt}\n\n${numberNote}`);
  const allowed = promise.roles.join(", ");
  const promiseNote = promptText(PipelinePromptKey.MetaThumbPromiseNote, { allowed });
  const onPromise = offPromiseThumbTexts(numbered, promise).length ? await generate(`${request.prompt}\n\n${promiseNote}`) : numbered;
  const fixedNumbers = fixMetaThumbNumbers(onPromise, facts);
  const m = keepPromiseThumbTexts(fixedNumbers, promise);
  console.log(`Chữ thumbnail: A="${m.thumbnailTextConfront}" B="${m.thumbnailText}" C="${m.thumbnailTextReversal}"\nNhân vật: ${m.thumbnailCast}`);

  const thumbs = await lifeThumbnails({ dir, m, number: c.number, title: v.meta.title, log: (t) => console.warn(`⚠ ${t}`) });
  if (!thumbs.length) throw new Error("Không vẽ được thumbnail nào.");
  const releaseId = await ensureRelease(videoId, false);
  for (const t of thumbs) await uploadAsset(videoId, releaseId, t.file, thumbFile(t.id));

  // Đã lên YouTube: chấm vidIQ (nếu có khoá) rồi đặt ảnh thắng. Chưa lên: thumbnail.jpg = phương án mặc định, lúc đăng publish.ts tự chấm 3 ảnh.
  const ytId = v.youtubeVideoId;
  const track = new Tracker(videoId, v.progress);
  const picked = ytId ? await chooseThumbnail(videoId, ytId, v.meta.title, thumbs, track) : null;
  const primary = picked?.file ?? (thumbs.find((t) => t.id === DEFAULT_THUMB) ?? thumbs[0]).file;
  const posted = path.join(dir, "thumbnail.jpg");
  if (primary !== posted) await copyFile(primary, posted);
  if (ytId) {
    const auth = await getYoutubeAuth(await channelOfVideo(videoId));
    if (!auth) throw new Error("Chưa kết nối YouTube.");
    await setThumbnail(await accessToken(auth.refreshToken), ytId, posted);
  }
  await uploadAsset(videoId, releaseId, posted, "thumbnail.jpg");
  await db().update(videos).set({ meta: { ...v.meta, thumbnailText: m.thumbnailText, ...(picked ? { thumbScores: picked.scores } : {}) } }).where(eq(videos.id, videoId));
  console.log(`✔ Thumbnail chuyện đời #${videoId}: ${thumbs.map((t) => t.id.toUpperCase()).join("/")}${picked ? ` — đã đặt ${picked.scores.chosen.toUpperCase()}` : " — chờ đăng (thumbnail.jpg = mặc định)"}`);
}
