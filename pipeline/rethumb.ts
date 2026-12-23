// Làm lại thumbnail cho video ĐÃ lên YouTube theo kiểu mới: 3 phương án (cận mặt / đối đầu / bùng nổ) + nhãn FULL,
// vidIQ chấm rồi đặt cái điểm cao nhất. Không đụng video. CLI: render.ts "thumbs:<videoId>".
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { loadSecrets } from "@/lib/secrets";
import { accessToken, getYoutubeAuth, channelOfVideo } from "@/lib/youtube";
import { Tracker } from "./progress";
import { heroRef } from "./hero";
import { ensureRelease, uploadAsset } from "./release";
import { thumbnail } from "./render";
import { THUMB_IDS, THUMB_LAYOUT, thumbStyles, thumbFile, thumbSeed, type ThumbId } from "./thumb-plan";
import { chooseThumbnail, setThumbnail } from "./youtube";
import { noNameRule, thumbTextRule } from "@/lib/meta-rules";
import { assertCommonWriting } from "@/lib/football/football-story";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Seed gốc vẽ lại thumbnail. */
const RETHUMB_SEED = 77;

/** Schema chữ + 3 prompt ảnh thumbnail; mô tả trường lấy từ kho prompt nên dựng lúc gọi. */
export function rethumbSchema() {
  const schema = z.object({
    thumbnailText: z.string().describe(promptText(PipelinePromptKey.MetaRethumbSchemaThumbText, { thumbTextRule: thumbTextRule(), noNameRule: noNameRule() })),
    a: z.string().describe(promptText(PipelinePromptKey.ImageRethumbSchemaA)),
    b: z.string().describe(promptText(PipelinePromptKey.ImageRethumbSchemaB)),
    c: z.string().describe(promptText(PipelinePromptKey.ImageRethumbSchemaC)),
  });

  return schema;
}

export async function rethumb(videoId: number) {
  await loadSecrets(true);
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v?.meta || !v.youtubeVideoId) throw new Error(`Video #${videoId} chưa có trên YouTube.`);
  const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  assertCommonWriting(s);

  // Tập: đọc tóm tắt mọi chương trong tập; video chương lẻ: chương của nó.
  const ids = v.meta.compilation?.videoIds ?? [];
  const chs = ids.length
    ? await db().select({ number: chapters.number, title: chapters.title, summary: chapters.summary }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(inArray(videos.id, ids))
    : [{ number: c.number, title: c.title, summary: c.summary }];
  const dir = path.resolve(`.render/rethumb-${videoId}`);
  await mkdir(dir, { recursive: true });
  // Ngoại hình + ảnh mẫu nam chính CỐ ĐỊNH của bộ (hero.ts) — thumbnail cùng một mặt với video.
  const hero = await heroRef(s, dir);
  const look = hero.look;
  const chapterLines = chs.map((x) => `Chương ${x.number} — ${x.title}: ${x.summary}`).join("\n");
  const m = await textProvider().generateJson({
    system: promptText(PipelinePromptKey.MetaRethumbSystem),
    prompt: promptText(PipelinePromptKey.MetaRethumbUser, { title: s.title, videoTitle: v.meta.title, look, chapterLines }),
    schema: rethumbSchema(),
    temperature: 0.8,
    tier: "cheap",
    job: "seo",
  });
  const releaseId = await ensureRelease(videoId, false);
  const thumbs: { id: ThumbId; file: string }[] = [];
  const styles = thumbStyles();
  for (const [i, id] of THUMB_IDS.entries()) {
    try {
      const imagePrompt = `${m[id]}, ${styles[id]}, ${look}`;
      const name = thumbFile(id).replace(/\.jpg$/, "");
      const refs = hero.file ? [hero.file] : undefined;
      const file = await thumbnail(dir, imagePrompt, m.thumbnailText, { name, seed: thumbSeed(RETHUMB_SEED, i), refs, layout: THUMB_LAYOUT[id] });
      await uploadAsset(videoId, releaseId, file, thumbFile(id));
      thumbs.push({ id, file });
      console.log(`  ✔ Thumbnail ${id.toUpperCase()}`);
    } catch (e) {
      console.warn(`⚠ Thumbnail ${id.toUpperCase()} lỗi:`, e instanceof Error ? e.message : e);
    }
  }
  if (!thumbs.length) throw new Error("Không vẽ được thumbnail nào.");
  const track = new Tracker(videoId, v.progress);
  const picked = await chooseThumbnail(videoId, v.youtubeVideoId, v.meta.title, thumbs, track);
  const auth = await getYoutubeAuth(await channelOfVideo(videoId));
  if (!auth) throw new Error("Chưa kết nối YouTube.");
  await setThumbnail(await accessToken(auth.refreshToken), v.youtubeVideoId, picked.file);
  await uploadAsset(videoId, releaseId, picked.file, "thumbnail.jpg");
  await db().update(videos).set({ meta: { ...v.meta, thumbnailText: m.thumbnailText, thumbScores: picked.scores } }).where(eq(videos.id, videoId));
  console.log(`✔ Đã đặt thumbnail ${picked.scores.chosen.toUpperCase()} — điểm ${JSON.stringify(picked.scores)}`);
}
