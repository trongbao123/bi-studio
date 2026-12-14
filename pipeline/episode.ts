// Nội dung của "tập ngày": meta/SEO vidIQ, mục lục chương + mục lục con, thumbnail, Short kịch tính nhất.
// Dựng video (concat) nằm ở compile.ts; file này chỉ làm phần chữ + ảnh.
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Chapter, Series, VideoMeta } from "@/db/schema";
import { QuotaExhaustedError, textProvider } from "@/lib/ai";
import { AI_NOTE, optimizeMeta } from "@/lib/seo-optimize";
import { channelUrlOf } from "@/lib/youtube";
import { composeDescription, hashtagsFor, headings, segmentsFromText } from "./description";
import { buildEpisodeToc, coldOpenSceneCount, fullLabel, shortSceneCount } from "./episode-plan";
import { duration, ffmpeg } from "./ffmpeg";
import { playlistUrl, seriesPlaylist } from "./playlist";
import { scenePrompts } from "./prompts";
import { heroRef } from "./hero";

type ScenePrompt = Awaited<ReturnType<typeof scenePrompts>>[number];
import { drawImage } from "./images";
import { motionPrompts, prepareClipImage } from "./i2v";
import { kaggleAuth, runI2v } from "./kaggle";
import { pool } from "./ffmpeg";
import { outroArgs } from "./outro";
import { sfxCutEvents, sfxTrackArgs, type SfxEvent } from "./sfx";
import { BURN_TEXT, buildVideo, FONT, LOGO_CROP, musicCredit, narrate, pickMusic, splitScenes, thumbnail } from "./render";
import { publishHourLabel } from "@/lib/channel-profile";
import { conformArgs } from "./still";
import { DEFAULT_THUMB, THUMB_IDS, THUMB_LAYOUT, thumbStyles, thumbFile, thumbSeed, type ThumbId } from "./thumb-plan";
import { chooseTitle, genreSeeds, keywordResearch, scoreTitles } from "./vidiq";
import { coldOpenRule, hookTitleRule, noNameRule, thumbTextRule } from "@/lib/meta-rules";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";


export type EpisodeInput = {
  s: Series;
  /** Chương của tập theo thứ tự, kèm thời lượng video chương (giây). */
  chapters: { chapter: Chapter; seconds: number }[];
  episodeNo: number;
  from: number;
  to: number;
  dir: string;
  videoId: number;
  /** Ảnh mẫu nam chính (điền trong buildEpisodeContent). */
  heroRef?: string | null;
  /** Ghi công nhạc nền gom từ các video chương. */
  credits: string[];
  previousEpisodeUrl: string | null;
  compilation: NonNullable<VideoMeta["compilation"]>;
};

/** Seed gốc vẽ thumbnail của tập. */
const EPISODE_THUMB_SEED = 42;

/** Schema meta tập; mô tả trường lấy từ kho prompt nên dựng lúc gọi. */
export function episodeSchema() {
  const schema = z.object({
    title: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaTitle, { hookTitleRule: hookTitleRule() })),
    titleAlternatives: z.array(z.string()).describe(promptText(PipelinePromptKey.MetaEpisodeSchemaTitleAlts)),
    description: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaDescription)),
    tags: z.array(z.string()).describe(promptText(PipelinePromptKey.MetaEpisodeSchemaTags)),
    thumbnailText: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaThumbText, { thumbTextRule: thumbTextRule(), noNameRule: noNameRule() })),
    thumbnailPrompt: z.string().describe(promptText(PipelinePromptKey.ImageEpisodeSchemaThumbPromptB)),
    thumbnailPromptConfront: z.string().describe(promptText(PipelinePromptKey.ImageEpisodeSchemaThumbPromptA)),
    thumbnailPromptBurst: z.string().describe(promptText(PipelinePromptKey.ImageEpisodeSchemaThumbPromptC)),
    characterLook: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaCharacterLook)),
    shortTitle: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaShortTitle, { hookTitleRule: hookTitleRule() })),
    shortDescription: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaShortDescription)),
    coldOpen: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaColdOpen, { coldOpenRule: coldOpenRule() })),
    hookText: z.string().optional().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaHookText, { noNameRule: noNameRule() })),
    shortScript: z.string().describe(promptText(PipelinePromptKey.MetaEpisodeSchemaShortScript)),
  });

  return schema;
}

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Các đoạn cuối của chương đưa AI viết meta tập. */
const EPISODE_BODY_TAIL_CHARS = 1500;

/** Số giây trong một giờ. */
const SECONDS_PER_HOUR = 3600;

/** Số ký tự đầu của tóm tắt mỗi chương đưa AI viết meta tập. */
const EPISODE_SUMMARY_CHARS = 600;

/** Số ký tự đầu của story bible đưa vào prompt meta tập. */
const EPISODE_BIBLE_CHARS = 2000;

/** Tóm tắt + đoạn cuối của từng chương trong tập, ngăn cách bằng dòng trống. */
function episodeBody(o: EpisodeInput): string {
  const parts = o.chapters.map(({ chapter: c }) => `Chương ${c.number}: ${c.title}\n  Tóm tắt: ${clip(c.summary, EPISODE_SUMMARY_CHARS)}\n  Đoạn cuối: ${clip(c.content.slice(-EPISODE_BODY_TAIL_CHARS), EPISODE_BODY_TAIL_CHARS)}`);

  return parts.join("\n\n");
}

async function writeMeta(o: EpisodeInput, seoText: string | null, total: number) {
  const seoBlock = seoText ? promptText(PipelinePromptKey.MetaEpisodeSeoBlock, { seoText }) : "";
  const hours = (total / SECONDS_PER_HOUR).toFixed(1);
  const fullLabelText = fullLabel(total);
  const bible = o.s.bible.slice(0, EPISODE_BIBLE_CHARS);
  const body = episodeBody(o);
  const system = promptText(PipelinePromptKey.MetaEpisodeSystem);
  const prompt = promptText(PipelinePromptKey.MetaEpisodeUser, { episodeNo: String(o.episodeNo), hours, fullLabelText, from: String(o.from), to: String(o.to), title: o.s.title, premise: o.s.premise, bible, body, seoBlock });
  const meta = await textProvider().generateJson({ system, prompt, schema: episodeSchema(), temperature: 0.8, tier: "quality", job: "seo" });

  return meta;
}

/**
 * Đoạn mở đầu cao trào 30–45 giây đặt trước chương đầu của tập: ảnh chuyển động + phụ đề, ~6 giây đổi ảnh.
 * Video cũ mở bằng câu đọc tên truyện trên 1 ảnh đứng yên → người xem từ đề xuất thoát sau ~10 giây, YouTube ngừng đẩy.
 * Encode lại cho trùng thông số chương tĩnh để ghép copy. Lỗi/hết quota thì bỏ đoạn mở đầu, không làm hỏng tập.
 */
/** Thẻ tên truyện chiếm ngần này giây cuối intro. */
const TITLE_CARD_SECONDS = 5;

/** Track tiếng đập theo nhịp đổi ảnh của intro; lỗi (thiếu ffmpeg filter, v.v.) thì trả null, intro vẫn chạy. */
async function buildCutSfx(dir: string, scenes: { start: number; end: number }[], seconds: number): Promise<string | null> {
  // Cú nổ mở màn ở giây 0 đi cùng chữ hook — giật người xem ngay khung đầu; sau đó đập theo nhịp cắt.
  const events: SfxEvent[] = [{ kind: "boom", at: 0 }, ...sfxCutEvents(scenes, seconds)];
  const file = path.join(dir, "cold-sfx.wav");
  try {
    await ffmpeg(sfxTrackArgs(events, seconds, file));
    return file;
  } catch (e) {
    console.warn("⚠ Bỏ tiếng hiệu ứng intro:", e instanceof Error ? e.message.slice(0, 200) : e);
    return null;
  }
}

/**
 * Clip động cho MỌI cảnh của đoạn mở đầu (đoạn quyết định người xem ở lại): vẽ ảnh trước (cùng tên file buildVideo dùng → không vẽ lại),
 * đẩy Kaggle (LTX), chờ có hạn. Chỉ chạy trên Actions khi có key Kaggle; lỗi/quá hạn → Map rỗng, mở đầu dùng ảnh tĩnh như cũ.
 */
async function coldOpenClips(o: EpisodeInput, dir: string, scenes: { text: string }[], prompts: ScenePrompt[]): Promise<Map<number, string>> {
  if (!kaggleAuth() || process.env.I2V === "0" || !(process.env.GITHUB_ACTIONS || process.env.I2V === "1")) return new Map();
  try {
    const img = (i: number) => path.join(dir, `cold-img-${i}.jpg`);
    await pool(prompts, 3, (p, i) => drawImage(p.prompt, img(i), { width: 1280, height: 768, seed: 1000 + i * 7, refs: o.heroRef && p.hero ? [o.heroRef] : undefined }));
    const motions = await motionPrompts(prompts.map((p, i) => ({ prompt: p.prompt, text: scenes[i].text })));
    const work = path.join(dir, "i2v");
    await mkdir(work, { recursive: true });
    const jobs = await Promise.all(prompts.map(async (_, i) => {
      const file = path.join(work, `in-${i}.jpg`);
      await prepareClipImage(img(i), file, LOGO_CROP);
      return { id: i, image: `in-${i}.jpg`, prompt: motions[i], file };
    }));
    const out = await runI2v({ videoId: o.videoId, dir: work, jobs });
    console.log(`  Mở đầu: ${out.clips.size}/${jobs.length} clip động${out.reason ? ` (${out.reason})` : ""}`);
    return out.clips;
  } catch (e) {
    if (e instanceof QuotaExhaustedError) throw e;
    console.warn("⚠ Mở đầu không có clip động:", e instanceof Error ? e.message.slice(0, 200) : e);
    return new Map();
  }
}

/** Dựng đoạn mở đầu cao trào của tập từ lời `coldOpen` của meta; ném lỗi khi meta thiếu lời. */
async function makeColdOpen(o: EpisodeInput, m: z.infer<ReturnType<typeof episodeSchema>>, music: string | null): Promise<{ file: string; seconds: number } | null> {
  if (!m.coldOpen?.trim()) throw new Error("Meta tập thiếu lời đoạn mở đầu (coldOpen)");
  try {
    const dir = path.join(o.dir, "cold");
    await mkdir(dir, { recursive: true });
    // Sau cao trào là câu chuyển ngắn rồi vào thẳng chương đầu (không đọc tên truyện / tên chương máy móc).
    const first = o.chapters[0]?.chapter;
    const bridge = first ? ` Chuyện bắt đầu từ chương ${first.number}, ${first.title}.` : "";
    const narration = await narrate(`${m.coldOpen.trim()}${bridge}`, dir, o.s.ttsVoice);
    const scenes = splitScenes(narration.cues, coldOpenSceneCount(narration.seconds), narration.seconds);
    const prompts = await scenePrompts(m.characterLook, scenes.map((x) => x.text));
    const clips = await coldOpenClips(o, dir, scenes, prompts);
    // Tiếng đập đúng nhịp đổi ảnh. Lỗi thì bỏ, intro vẫn có giọng + nhạc như cũ.
    const sfx = await buildCutSfx(dir, scenes, narration.seconds);
    // Thẻ tên truyện + số tập hiện ở CUỐI intro rồi mở thẳng vào chương 1 (kiểu title card của phim).
    const card = `${o.s.title}\nTẬP ${o.episodeNo}`;
    const raw = await buildVideo({
      dir, name: "cold", narration, scenes, prompts, music, sfx,
      titleCard: card, titleCardStart: Math.max(0, narration.seconds - TITLE_CARD_SECONDS),
      hook: m.hookText?.trim() || undefined, clips, heroRef: o.heroRef,
      w: 1920, h: 1080, imgW: 1280, imgH: 768, fontSize: 62, marginV: 70,
    });
    const file = path.join(dir, "cold-open.mp4");
    await ffmpeg(conformArgs({ input: raw.out, out: file, w: 1920, h: 1080 }));
    const seconds = await duration(file);
    // YouTube bỏ cả mục lục nếu có mốc < 10 giây.
    if (seconds < 10) throw new Error(`đoạn mở đầu chỉ ${seconds.toFixed(1)} giây (YouTube bỏ mục lục nếu mốc < 10 giây)`);
    console.log(`  Mở đầu cao trào: ${seconds.toFixed(1)} giây, ${scenes.length} ảnh`);
    return { file, seconds };
  } catch (e) {
    // KHÔNG đăng tập thiếu đoạn mở đầu: tập 25/29/30/39/40 bị bỏ mở đầu vì hết quota → mở bằng 1 ảnh đứng im ~60 giây,
    // mất 83% người xem trong phút đầu. Ném lỗi để cả tập chờ lượt sau (compile thử lại sau 5 giờ, chương giữ nguyên).
    if (e instanceof QuotaExhaustedError) throw new QuotaExhaustedError(`Đoạn mở đầu tập hết quota — tập chờ lượt sau: ${e.message}`);
    throw new Error(`Không dựng được đoạn mở đầu tập: ${e instanceof Error ? e.message : e}`);
  }
}

/**
 * Màn kết 15 giây kêu gọi thích / chia sẻ / đăng ký, ghép vào CUỐI tập.
 * Nền lấy từ chính khung hình gần cuối video: không vẽ ảnh mới nên không tốn quota ảnh, và nhìn liền mạch với cảnh vừa xem.
 * Chừa sẵn cột phải cho thẻ End Screen thật (đặt tay trong Studio — YouTube không cho đặt qua API), xem OUTRO_CARD_SLOTS.
 * Lỗi gì cũng chỉ bỏ màn kết, không làm hỏng tập.
 */
export async function makeOutro(o: { dir: string; video: string; videoId: number; seconds: number }): Promise<{ file: string; seconds: number } | null> {
  try {
    const dir = path.join(o.dir, "outro");
    await mkdir(dir, { recursive: true });
    const bg = path.join(dir, "bg.jpg");
    // Khung hình 3 giây trước khi hết: cuối chương mờ ra đen nên lấy đúng khung cuối sẽ ra ảnh đen.
    await ffmpeg(["-ss", Math.max(0, o.seconds - 3).toFixed(2), "-i", o.video, "-frames:v", "1", "-q:v", "3", "-update", "1", bg]);
    const file = path.join(dir, "outro.mp4");
    await ffmpeg(
      outroArgs({
        img: bg, out: file, font: FONT, w: 1920, h: 1080, burnText: BURN_TEXT,
        music: await pickMusic(o.videoId),
        // Tập ngày chỉ có ở kênh gốc: giờ đăng lấy từ hồ sơ kênh để đổi lịch là chữ đổi theo.
        publishHour: publishHourLabel("main"),
      }),
    );
    const seconds = await duration(file);
    console.log(`  Màn kết: ${seconds.toFixed(1)} giây`);
    return { file, seconds };
  } catch (e) {
    console.warn("⚠ Bỏ qua màn kết:", e instanceof Error ? e.message : e);
    return null;
  }
}

export type ShortInput = { dir: string; voice: string; script: string; characterLook: string; hook: string; music: string | null; heroRef?: string | null };

/** Dựng Short 15–20 giây từ lời đọc; ném lỗi (kể cả QuotaExhaustedError) để người gọi quyết định. Trả đường dẫn short.mp4. */
export async function renderShort(o: ShortInput): Promise<string> {
  const dir = path.join(o.dir, "short");
  await mkdir(dir, { recursive: true });
  const narration = await narrate(o.script, dir, o.voice, undefined, 34);
  // ~3,5 giây đổi 1 ảnh.
  const scenes = splitScenes(narration.cues, shortSceneCount(narration.seconds), narration.seconds);
  const raw = await scenePrompts(o.characterLook, scenes.map((x) => x.text));
  const video = await buildVideo({
    dir, name: "short", narration, scenes, music: o.music,
    prompts: raw.map((p) => ({ ...p, prompt: `${p.prompt}, vertical portrait composition` })),
    w: 1080, h: 1920, imgW: 768, imgH: 1408, fontSize: 80, marginV: 520, hook: o.hook, progressBar: true, heroRef: o.heroRef,
  });
  return video.out;
}

export type ThumbVariant = { id: ThumbId; file: string };

/**
 * 3 phương án thumbnail: (a) cận mặt + chữ, (b) đối đầu quái vật/kẻ thù, (c) sức mạnh bùng nổ; nhãn "FULL 1H30" góc trên.
 * Lưu thumb-a/b/c.jpg; (a) còn được chép thành thumbnail.jpg (màn web + đăng lại dùng tên này).
 * (a) lỗi thì không có thumbnail (như trước); (b)/(c) lỗi chỉ bỏ phương án đó.
 */
async function makeThumbnails(o: EpisodeInput, m: z.infer<ReturnType<typeof episodeSchema>>): Promise<ThumbVariant[]> {
  const prompts: Record<ThumbId, string> = { a: m.thumbnailPromptConfront, b: m.thumbnailPrompt, c: m.thumbnailPromptBurst };
  const out: ThumbVariant[] = [];
  const styles = thumbStyles();
  for (const [i, id] of THUMB_IDS.entries()) {
    try {
      const imagePrompt = `${prompts[id] || m.thumbnailPrompt}, ${styles[id]}, ${m.characterLook}`;
      const name = thumbFile(id).replace(/\.jpg$/, "");
      const refs = o.heroRef ? [o.heroRef] : undefined;
      const file = await thumbnail(o.dir, imagePrompt, m.thumbnailText, { name, seed: thumbSeed(EPISODE_THUMB_SEED, i), refs, layout: THUMB_LAYOUT[id] });
      out.push({ id, file });
    } catch (e) {
      console.warn(`⚠ Thumbnail ${id.toUpperCase()} lỗi:`, e instanceof Error ? e.message : e);
    }
  }
  const primary = out.find((t) => t.id === DEFAULT_THUMB) ?? out[0];
  if (primary) await copyFile(primary.file, path.join(o.dir, "thumbnail.jpg"));
  return out;
}

export async function buildEpisodeContent(o: EpisodeInput) {
  const durations = o.chapters.map((c) => c.seconds);
  const total = durations.reduce((a, b) => a + b, 0);
  const seo = await keywordResearch(genreSeeds(o.s.genre));
  const keywords = seo?.keywords.map((k) => k.keyword) ?? [];
  console.log(`  Từ khóa: ${seo?.keywords.slice(0, 6).map((k) => `${k.keyword} (${k.overall})`).join(", ") ?? "không có"}`);
  const m = await writeMeta(o, seo?.text ?? null, total);
  console.log(`  Meta bởi ${textProvider().lastModel}`);
  // Ngoại hình nam chính CỐ ĐỊNH cả bộ (hero.ts) thay cho mô tả AI viết riêng mỗi tập → mở đầu/Short/thumbnail cùng một mặt.
  const hero = await heroRef(o.s, o.dir);
  m.characterLook = hero.look;
  o.heroRef = hero.file;

  // Chỉ chấm các phương án AI viết theo khuôn giật tít; KHÔNG xin vidIQ tự nghĩ tiêu đề (nó đặt kiểu 'Tên nhân vật: …', lệch khuôn, tốn 5 credit).
  // Không nối "| Tập N" vào tiêu đề — số tập/chương đã nằm trên ruy băng thumbnail.
  const options = [m.title, ...(m.titleAlternatives ?? [])].filter(Boolean);
  const scores = await scoreTitles(options);
  const all = options.map((t, i) => ({ title: t, score: scores?.[i] ?? null }));
  for (const x of all) console.log(`  ${x.score ?? "?"} — ${x.title}`);
  const best = chooseTitle(all);
  const title = best.title.length > 100 ? `${best.title.slice(0, 99)}…` : best.title;

  const music = await pickMusic(o.videoId);
  const draft: VideoMeta = {
    title, description: `${m.description}\n\n${AI_NOTE}`, tags: m.tags,
    shortTitle: m.shortTitle, shortDescription: m.shortDescription,
    shortScript: m.shortScript, thumbnailText: m.thumbnailText, characterLook: m.characterLook,
    seo: { titleScore: best.score, titleOptions: all, keywords }, compilation: o.compilation,
  };
  const fixed = await optimizeMeta(
    draft,
    { channel: o.s.channel, seriesTitle: o.s.title, chapterNumber: o.to, chapterTitle: `tập ${o.episodeNo}, chương ${o.from}–${o.to}, nghe liền mạch`, summary: o.chapters.map((c) => c.chapter.summary).filter(Boolean).join("\n") },
    { log: console.log },
  );

  // Mục lục: mỗi chương một mốc + mục con theo tỉ lệ nội dung (video chương không lưu phụ đề).
  const items = [];
  for (const { chapter: c, seconds } of o.chapters) {
    const segs = segmentsFromText(c.content, seconds);
    const names = await headings(segs).catch(() => segs.map((_, i) => (i === 0 ? "Mở đầu" : `Phần ${i + 1}`)));
    items.push({ number: c.number, title: c.title, seconds, sub: segs.map((sg, i) => ({ start: sg.start, title: names[i] })) });
  }
  const pl = await seriesPlaylist(o.s.id).catch(() => null);
  const links = [
    ...(pl ? [`📜 Nghe trọn bộ theo thứ tự: ${playlistUrl(pl)}`] : []),
    ...(o.previousEpisodeUrl ? [`⏮ Tập trước: ${o.previousEpisodeUrl}`] : []),
  ];
  console.log("● Mở đầu cao trào");
  const coldOpen = await makeColdOpen(o, m, music);
  const toc = buildEpisodeToc(items, coldOpen ? { seconds: coldOpen.seconds, title: "Mở đầu" } : undefined);
  const description = composeDescription(
    fixed.meta.description, toc, links, hashtagsFor(keywords, o.s.channel), o.credits.join("\n\n"),
    await channelUrlOf(o.s.channel).catch(() => undefined),
  );
  const credit = music ? `\n\n${musicCredit(music)}` : "";
  const meta: VideoMeta = { ...fixed.meta, title, description, shortDescription: `${fixed.meta.shortDescription}${credit}`, compilation: o.compilation,
    shortScript: m.shortScript, thumbnailText: m.thumbnailText, characterLook: m.characterLook,
  };
  console.log(`  Điểm SEO: ${fixed.score}; tiêu đề: ${meta.title}`);

  console.log("● Thumbnail (3 phương án)");
  const thumbs = await makeThumbnails(o, m);
  const thumb = (thumbs.find((t) => t.id === DEFAULT_THUMB) ?? thumbs[0])?.file ?? null;
  return { meta, thumb, thumbs, short: null, coldOpen };
}
