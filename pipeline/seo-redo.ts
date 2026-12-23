// Làm lại SEO (tiêu đề / mô tả / tag) cho video ĐÃ lên YouTube theo cách mới: từ khóa thật vidIQ (VN) + vidIQ chấm tiêu đề,
// rồi cập nhật thẳng lên YouTube. Không render lại video. Chạy: render.yml với video_id = "seo:<id>".
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos, type VideoMeta } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { assertCommonWriting } from "@/lib/football/football-story";
import { scoreMeta, totalScore } from "@/lib/flow/seo";
import { AI_NOTE, optimizeMeta } from "@/lib/seo-optimize";
import { lifePublicTitleProblem } from "@/lib/story/life-publication-meta";
import { auditLifePublication } from "./life-publication-audit";
import { LIFE_CAPTION_FIELDS } from "@/lib/story/constants/life-publication.constant";
import { LifePublicationAuditScope } from "@/lib/story/enums/LifePublicationAuditScope.enum";
import { LifePublicationField } from "@/lib/story/enums/LifePublicationField.enum";
import { PUBLIC_TITLE_LIMIT } from "@/lib/story/constants/life-publication.constant";
import { loadSecrets } from "@/lib/secrets";
import { updateYoutubeSnippet } from "@/lib/youtube";
import { isLifeStory } from "@/lib/story/life";
import { saveRefreshedMeta } from "@/lib/story/metadata-hold-store";
import { enrichDescription, segmentsFromText } from "./description";
import { playlistUrl, seriesPlaylist } from "./playlist";
import { refreshLifeMetadata, videoMeta } from "./prompts";
import { closeVidiq, genreSeeds, keywordResearch, pickBestTitle } from "./vidiq";

export async function redoSeo(videoId: number) {
  await loadSecrets(true);
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v?.meta) throw new Error(`Video #${videoId} chưa có meta.`);
  const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  assertCommonWriting(s);
  const before = totalScore(scoreMeta(v.meta, s.title));
  console.log(`▶ SEO video #${videoId} — chương ${c.number}. Tiêu đề cũ: ${v.meta.title}`);

  if (isLifeStory(s)) {
    const meta = await refreshLifeMetadata({ series: s, chapter: c, existing: v.meta });
    if (v.youtubeVideoId) {
      await updateYoutubeSnippet(v.youtubeVideoId, meta, true);
    }
    await saveRefreshedMeta({ videoId, meta, previous: v });
    console.log(`✔ Đã cập nhật metadata theo bản học đối thủ cho video #${videoId}.`);
    return;
  }

  const seo = await keywordResearch(genreSeeds(s.genre));
  const keywords = seo?.keywords.map((k) => k.keyword) ?? [];
  console.log(`  Từ khóa: ${seo?.keywords.slice(0, 6).map((k) => `${k.keyword} (${k.overall})`).join(", ") ?? "không có"}`);
  const source = { series: s, chapter: c, seo: seo?.text };
  const m = await videoMeta(source);
  console.log(`  Meta mới bởi ${textProvider().lastModel}`);

  // Giữ cả tiêu đề đang dùng làm ứng viên: làm lại không bao giờ được ra tiêu đề điểm thấp hơn.
  // Cả các tiêu đề từng chấm ở lần trước (vd bản 89 điểm bị thay nhầm) cũng là ứng viên.
  const past = (v.meta.seo?.titleOptions ?? []).filter((x) => (x.score ?? 0) >= 80).map((x) => x.title);
  const options = [...new Set([v.meta.title, ...past, m.title, ...(m.titleAlternatives ?? [])].filter(Boolean))];
  const picked = await pickBestTitle(options, m.description, 90, 3);
  const all = picked?.all ?? options.map((title) => ({ title, score: null }));
  for (const x of all) console.log(`  ${x.score ?? "?"} — ${x.title}`);
  const top = picked?.best ?? all[0];
  // Tiêu đề vidIQ gợi ý hay thiếu số chương → gắn thêm nếu còn chỗ (≤ 100 ký tự).
  const tail = ` | Chương ${c.number}`;
  const best = /chương\s*\d+/i.test(top.title) || top.title.length + tail.length > PUBLIC_TITLE_LIMIT ? top : { ...top, title: `${top.title}${tail}` };

  // Giữ phần ghi công nhạc (nếu có) ở cuối mô tả cũ.
  const credit = v.meta.description.match(/\n\nNhạc nền:[\s\S]*$/)?.[0] ?? "";
  const draft: VideoMeta = {
    ...v.meta,
    title: best.title.length > 100 ? `${best.title.slice(0, 97)}…` : best.title,
    description: `${m.description}\n\n${AI_NOTE}`,
    tags: m.tags,
    shortTitle: m.shortTitle,
    shortDescription: m.shortDescription,
    seo: { titleScore: best.score, titleOptions: all, keywords },
  };
  const fixed = await optimizeMeta(draft, { channel: s.channel, seriesTitle: s.title, chapterNumber: c.number, chapterTitle: c.title, summary: c.summary }, { log: console.log });
  const pl = await seriesPlaylist(s.id);
  const meta = await enrichDescription(
    { ...fixed.meta, description: `${fixed.meta.description}${credit}` },
    {
      segments: segmentsFromText(c.content, v.durationSec ?? 900), seriesId: s.id, chapterNumber: c.number,
      keywords, links: pl ? [`📜 Nghe trọn bộ theo thứ tự: ${playlistUrl(pl)}`] : [],
    },
  );
  console.log(`  Điểm SEO app: ${before} → ${fixed.score}; vidIQ tiêu đề: ${best.score ?? "?"}`);

  if (v.youtubeVideoId) {
    await updateYoutubeSnippet(v.youtubeVideoId, { title: meta.title, description: meta.description, tags: meta.tags }, isLifeStory(s));
    console.log(`  ✔ Đã cập nhật YouTube ${v.youtubeVideoId}`);
  }
  await db().update(videos).set({ meta, updatedAt: new Date() }).where(eq(videos.id, videoId));
  console.log(`✔ Tiêu đề mới: ${meta.title}\nTag: ${meta.tags.join(", ")}`);
  await closeVidiq();
}

/** retitle:<id> — chuyện đời: trả tiêu đề về đúng tiêu đề truyện (DB + YouTube nếu đã đăng), giữ mô tả/tag. */
export async function retitleLife(videoId: number) {
  await loadSecrets(true);
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v?.meta) throw new Error(`Video #${videoId} chưa có meta.`);
  const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  if (!isLifeStory(s)) throw new Error(`Video #${videoId} không phải chuyện đời.`);

  const title = c.title.trim();
  const titleProblem = lifePublicTitleProblem({ title, story: c.content });
  if (titleProblem) {
    throw new Error(`Không thể dùng tiêu đề nội bộ: ${titleProblem}`);
  }

  const knownCaptionFields = LIFE_CAPTION_FIELDS.filter(field => Boolean(v.meta?.[field]?.trim()));
  const fields = [LifePublicationField.Title, ...knownCaptionFields];
  const finalCopy = { ...v.meta, title };
  const auditIssues = await auditLifePublication({ story: c.content, draft: finalCopy, fields });
  if (auditIssues.length) {
    throw new Error(`Cần làm lại đồng thời metadata và thumbnail: ${auditIssues.join(" ")}`);
  }

  if (title === v.meta.title) return console.log(`#${videoId} đã đúng tiêu đề: ${title}`);

  const allCaptionsKnown = knownCaptionFields.length === LIFE_CAPTION_FIELDS.length;
  const lifePublicationAudit = allCaptionsKnown ? { status: "passed" as const, scope: LifePublicationAuditScope.Captions } : undefined;
  const previousHeader = v.meta.title + "\n\n";
  const previousDescription = v.meta.description;
  const description = previousDescription.startsWith(previousHeader)
    ? title + previousDescription.slice(v.meta.title.length)
    : previousDescription;
  const meta = { ...v.meta, title, description, lifePublicationAudit };
  if (v.youtubeVideoId) await updateYoutubeSnippet(v.youtubeVideoId, { title, description: meta.description, tags: meta.tags }, true);
  await db().update(videos).set({ meta, updatedAt: new Date() }).where(eq(videos.id, videoId));
  console.log(`✔ #${videoId}: "${v.meta.title}" → "${title}"${v.youtubeVideoId ? ` (đã cập nhật youtu.be/${v.youtubeVideoId})` : ""}`);
}
