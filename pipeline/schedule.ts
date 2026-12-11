import { companionPublishAt, companionUploads } from "@/lib/companion-schedule";
import { and, count, eq as eqOp, gte, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series as seriesT, videos } from "@/db/schema";
import { channelProfile, publishSpacingDays } from "@/lib/channel-profile";
import { occupiesDailySlot, pickPublishSlot, pickSpacedSlot } from "./episode-plan";

/**
 * Khung giờ đăng tiếp theo của MỘT kênh: giờ đăng của kênh (publishHourUtc ở hồ sơ kênh), mỗi kênh mỗi ngày 1 video (chương hoặc tập),
 * bắt đầu từ hôm nay (hoặc mai nếu còn < 2 tiếng). Các kênh không chiếm ngày của nhau.
 */
export async function nextPublishSlot(channel = "main", now = new Date()) {
  const { taken, hourUtc, spacing } = await readChannelCalendar({ channel, now, connection: db() });
  return pickSpacedSlot(taken.map(row => row.at!), hourUtc, spacing, now);
}

type CalendarRequest = { channel: string; now: Date; connection: Pick<ReturnType<typeof db>, "select"> };

/** Bản gộp cũ có khung riêng; video chương và tập ngày dùng chung lịch của kênh. */
export async function readChannelCalendar({ channel, now, connection }: CalendarRequest) {
  const taken = await connection
    .select({ id: videos.id, at: videos.publishAt, meta: videos.meta })
    .from(videos)
    .innerJoin(chapters, eqOp(chapters.id, videos.chapterId))
    .innerJoin(seriesT, eqOp(seriesT.id, chapters.seriesId))
    .where(and(isNotNull(videos.publishAt), gte(videos.publishAt, now), eqOp(seriesT.channel, channel)));
  // Bản gộp 5 chương cũ có khung riêng (12h VN) — không chiếm ngày; tập ngày thì chiếm.
  // Kênh đăng thưa (chuyện đời: 3 ngày/truyện) thì giãn cách theo hồ sơ kênh.
  const profile = channelProfile(channel);
  const spacing = publishSpacingDays(profile, profile.backlogEveryDays ? await rankedBacklog(channel, connection) : 0);
  return { taken: taken.filter(row => occupiesDailySlot(row.meta)), hourUtc: profile.publishHourUtc, spacing };
}

/** Video tồn được xếp hạng (`meta.renderRank`) của kênh chưa lên YouTube — gồm cả video đang được xếp lịch. */
async function rankedBacklog(channel: string, connection: Pick<ReturnType<typeof db>, "select"> = db()) {
  const [row] = await connection
    .select({ n: count() })
    .from(videos)
    .innerJoin(chapters, eqOp(chapters.id, videos.chapterId))
    .innerJoin(seriesT, eqOp(seriesT.id, chapters.seriesId))
    .where(and(eqOp(seriesT.channel, channel), sql`${videos.meta} ? 'renderRank'`, isNull(videos.youtubeVideoId), ne(videos.status, "failed")));
  return row?.n ?? 0;
}

/** Giữ lịch cũ nếu còn ở tương lai (≥ 15 phút), không thì lấy khung giờ mới — render lại muộn không đăng vào giờ đã qua. */
export async function keepOrNextSlot(current: Date | null, channel = "main") {
  return current && current.getTime() > Date.now() + 15 * 60_000 ? current : nextPublishSlot(channel);
}

/** Dời lịch các video chương của kênh gốc đã lên lịch ở tương lai về đúng giờ đăng của kênh gốc cùng ngày (DB + YouTube nếu đã upload). */
export async function rescheduleToPublishHour() {
  const { loadSecrets } = await import("@/lib/secrets");
  const { updateYoutubePublishAt } = await import("@/lib/youtube");
  const { eq } = await import("drizzle-orm");
  await loadSecrets(true);
  const rows = await db()
    .select({ id: videos.id, at: videos.publishAt, yt: videos.youtubeVideoId, short: videos.youtubeShortId, meta: videos.meta })
    .from(videos)
    .innerJoin(chapters, eqOp(chapters.id, videos.chapterId))
    .innerJoin(seriesT, eqOp(seriesT.id, chapters.seriesId))
    // Lệnh cũ cho video chương lẻ của kênh gốc.
    .where(and(isNotNull(videos.publishAt), gte(videos.publishAt, new Date()), eqOp(seriesT.channel, "main")));
  // Giữ thứ tự cũ, mỗi ngày 1 video: giờ mới đã qua thì giữ nguyên lịch cũ (không đẩy sang ngày đã có video).
  const list = rows.filter((x) => !x.meta?.compilation && !x.meta?.shortClip).sort((a, b) => a.at!.getTime() - b.at!.getTime());
  const used = new Set<string>();
  for (const r of list) {
    const at = new Date(r.at!);
    at.setUTCHours(channelProfile("main").publishHourUtc, 0, 0, 0);
    const day = at.toISOString().slice(0, 10);
    if (at.getTime() < Date.now() + 15 * 60_000 || used.has(day)) {
      used.add(r.at!.toISOString().slice(0, 10));
      continue;
    }
    used.add(day);
    if (r.at!.getTime() === at.getTime()) continue;
    if (r.yt) await updateYoutubePublishAt(r.yt, at);
    for (const clip of companionUploads(r.meta, r.short)) {
      await updateYoutubePublishAt(clip.id, companionPublishAt(at, clip.index, new Date()));
    }
    await db().update(videos).set({ publishAt: at }).where(eq(videos.id, r.id));
    console.log(`  #${r.id} → ${at.toISOString()}`);
  }
}

/** Đặt lịch đăng cụ thể cho 1 video (DB + YouTube). Dùng sửa tay: CLI "setpublish:<id>:<ISO>". */
export async function setPublishAt(videoId: number, at: Date) {
  const { loadSecrets } = await import("@/lib/secrets");
  const { updateYoutubePublishAt } = await import("@/lib/youtube");
  const { eq } = await import("drizzle-orm");
  await loadSecrets(true);
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (v.youtubeVideoId) await updateYoutubePublishAt(v.youtubeVideoId, at);
  for (const clip of companionUploads(v.meta, v.youtubeShortId)) {
    await updateYoutubePublishAt(clip.id, companionPublishAt(at, clip.index, new Date()));
  }
  await db().update(videos).set({ publishAt: at }).where(eq(videos.id, videoId));
  console.log(`  #${videoId} → ${at.toISOString()}`);
}

/**
 * Giữ lại tập chưa đạt chuẩn: video + Short về riêng tư, bỏ lịch công chiếu, tập đánh dấu lỗi "chờ dựng lại"
 * → các chương được giải phóng để ghép lại (compile tự thử lại). Không xoá gì trên YouTube.
 */
export async function holdEpisodes(ids: number[]) {
  const { loadSecrets } = await import("@/lib/secrets");
  const { holdYoutubeVideo } = await import("@/lib/youtube");
  const { eq } = await import("drizzle-orm");
  await loadSecrets(true);
  for (const id of ids) {
    const [v] = await db().select().from(videos).where(eq(videos.id, id));
    if (!v) continue;
    if (v.publishAt && v.publishAt < new Date()) {
      console.log(`  #${id} đã công chiếu — bỏ qua`);
      continue;
    }
    for (const yt of [v.youtubeVideoId, ...companionUploads(v.meta, v.youtubeShortId).map((clip) => clip.id)]) if (yt) await holdYoutubeVideo(yt);
    await db()
      .update(videos)
      .set({ publishAt: null, status: "failed", error: "Giữ lại (riêng tư): chưa đạt chuẩn — chờ dựng lại có đoạn mở đầu + nhịp mới", updatedAt: new Date() })
      .where(eq(videos.id, id));
    console.log(`  #${id} → riêng tư, bỏ lịch (${v.youtubeVideoId ?? "-"} / Short ${v.youtubeShortId ?? "-"})`);
  }
}

/**
 * Job "ngâm rồi lên lịch": mọi tập còn riêng tư (chưa tới giờ công chiếu) được xếp lại theo vòng xoay các bộ đang chạy
 * (mỗi ngày một bộ, bộ chưa có tập thì nhường lượt). Chỉ đổi những tập bị lệch; tập sắp chiếu trong < 2 giờ giữ nguyên.
 * Chạy cuối mỗi lượt daily (sau khi dựng tập mới) và CLI "rotate".
 */
export async function rotateSchedule(now = new Date()) {
  const { loadSecrets } = await import("@/lib/secrets");
  await loadSecrets(true);
  // Mỗi kênh xoay vòng riêng (mỗi kênh mỗi ngày một tập) — kênh này không chiếm ngày của kênh kia.
  const chans = await db().selectDistinct({ ch: seriesT.channel }).from(seriesT);
  for (const { ch } of chans) await rotateChannel(ch, now);
}

async function rotateChannel(channel: string, now: Date) {
  const { updateYoutubePublishAt } = await import("@/lib/youtube");
  const { asc, eq, gt, lt, desc } = await import("drizzle-orm");
  const { planRotation } = await import("./episode-plan");
  const firstDay = pickPublishSlot([], channelProfile(channel).publishHourUtc, now);
  const rows = await db()
    .select({ id: videos.id, at: videos.publishAt, yt: videos.youtubeVideoId, short: videos.youtubeShortId, meta: videos.meta })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(seriesT, eq(seriesT.id, chapters.seriesId))
    .where(and(isNotNull(videos.publishAt), gte(videos.publishAt, firstDay), eq(seriesT.channel, channel)));
  const episodes = rows.filter((r) => r.meta?.compilation?.episode && !r.meta.shortClip);
  if (!episodes.length) return;
  // Ngày đã có video khác (video chương lẻ…) của kênh này chiếm thì không xếp tập vào.
  const blockedDays = new Set(rows.filter((r) => occupiesDailySlot(r.meta) && !r.meta?.compilation?.episode).map((r) => r.at!.toISOString().slice(0, 10)));
  const order = (
    await db()
      .select({ id: seriesT.id })
      .from(seriesT)
      .where(and(eq(seriesT.autopilot, true), gt(seriesT.episodeChapters, 0), eq(seriesT.channel, channel)))
      .orderBy(asc(seriesT.id))
  ).map((s) => s.id);
  // Bộ vừa lên sóng gần nhất trên kênh này → lượt kế tiếp là bộ sau nó.
  const [last] = (
    await db()
      .select({ at: videos.publishAt, meta: videos.meta })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(seriesT, eq(seriesT.id, chapters.seriesId))
      .where(and(isNotNull(videos.publishAt), lt(videos.publishAt, firstDay), eq(seriesT.channel, channel)))
      .orderBy(desc(videos.publishAt))
      .limit(20)
  ).filter((r) => r.meta?.compilation?.episode);
  const plan = planRotation({
    episodes: episodes.map((e) => ({ id: e.id, seriesId: e.meta!.compilation!.seriesId, episodeNo: e.meta!.compilation!.episodeNo ?? e.meta!.compilation!.to })),
    order, lastSeries: last?.meta?.compilation?.seriesId ?? null, firstDay, blockedDays,
  });
  for (const e of episodes) {
    const at = plan.get(e.id)!;
    if (at.getTime() === e.at!.getTime()) continue;
    if (e.yt) await updateYoutubePublishAt(e.yt, at);
    for (const clip of companionUploads(e.meta, e.short)) {
      await updateYoutubePublishAt(clip.id, companionPublishAt(at, clip.index, new Date()));
    }
    await db().update(videos).set({ publishAt: at }).where(eq(videos.id, e.id));
    console.log(`  🔁 [${channel}] tập #${e.id} (bộ #${e.meta!.compilation!.seriesId}, tập ${e.meta!.compilation!.episodeNo ?? "?"}) → ${at.toISOString()}`);
  }
}
