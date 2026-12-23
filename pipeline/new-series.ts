// Tạo bộ truyện mới theo mô-típ (CLI: render.ts "newseries:trungsinh,xuyenkhong,hethong") và in danh sách bộ ("series").
// Chạy trên runner (có DATABASE_URL + gói AI). Bộ cùng thể loại đã có thì bỏ qua → chạy lại không tạo trùng.
import { asc, eq, inArray, sql } from "drizzle-orm";
import { withReservedTransaction } from "@/db/transaction";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";
import { draftBible } from "@/lib/story/service";
import { seriesSettingsFrom, tropeOf } from "@/lib/story/tropes";
import { firstPersonStyle } from "@/lib/story/prompts";
import { escapeHtml, notify } from "@/lib/notify";
import {
  lifeBible, LIFE_GENRE, lifePilot, lifePremise, lifeStyle, LIFE_TARGET_WORDS, LIFE_TTS_VOICE, lifeVoiceStyle, pilotOutline,
} from "@/lib/story/life";
import { assertCommonWriting, FOOTBALL_CHANNEL_KEY, FOOTBALL_GENRE, isFootballStory } from "@/lib/football/football-story";
import { historyBible, HISTORY_GENRE, historyPilot, historyPremise, historyStyle, HISTORY_TARGET_WORDS, topicOutline } from "@/lib/story/history";

export async function newSeries(keys: string[]) {
  await loadSecrets(true);
  const all = await db().select().from(series).orderBy(asc(series.id));
  // Mẫu: bộ autopilot chạy chế độ tập (đang lên kênh) — bộ mới đi theo đúng nhịp đó.
  const storyRows = all.filter((s) => !isFootballStory(s));
  const template = storyRows.find((s) => s.autopilot && s.episodeChapters > 0) ?? storyRows.find((s) => s.autopilot);
  console.log(`Mẫu cấu hình: ${template ? `#${template.id} ${template.title}` : "(không có — dùng mặc định)"}`);
  for (const key of keys) {
    const t = tropeOf(key);
    const dup = all.find((s) => s.genre === t.genre);
    if (dup) {
      console.log(`• ${t.genre}: đã có #${dup.id} ${dup.title} — bỏ qua`);
      continue;
    }
    console.log(`▶ ${t.genre}: viết story bible…`);
    const draft = await draftBible(t.idea, t.genre);
    const [row] = await db()
      .insert(series)
      .values({ ...draft, style: firstPersonStyle(), genre: t.genre, ...seriesSettingsFrom(template) })
      .returning({ id: series.id });
    console.log(`✔ #${row.id} ${draft.title}\n  ${draft.premise}`);
    await notify(`🆕 Bộ mới <b>${escapeHtml(draft.title)}</b> (${escapeHtml(t.genre)}) — #${row.id}, đã bật tự chạy.\n${escapeHtml(draft.premise.slice(0, 400))}`);
  }
  await listSeries();
}

/**
 * Kênh chuyện đời (CLI: render.ts "newlife" hoặc "newlife:<khoá kênh>"): 1 "bộ" = cả kênh, mỗi chương một truyện độc lập đăng riêng
 * (episodeChapters = 0), nạp sẵn 10 truyện thử nghiệm theo đúng thứ tự kế hoạch. Đã có bộ chuyện đời trên kênh đó thì bỏ qua.
 */
export async function newLifeSeries(channel = "chuyen-doi") {
  if (!/^[a-z0-9-]{1,24}$/.test(channel)) throw new Error(`Khoá kênh không hợp lệ: ${channel}`);

  assertCommonWriting({ channel });
  await loadSecrets(true);
  const [dup] = await db().select().from(series).where(sql`${series.genre} = ${LIFE_GENRE} and ${series.channel} = ${channel}`);
  if (dup) {
    console.log(`• Kênh ${channel} đã có bộ chuyện đời #${dup.id} ${dup.title} — bỏ qua`);
    return listSeries();
  }
  const [row] = await db()
    .insert(series)
    .values({
      title: "Chuyện Đời Lắng Đọng", genre: LIFE_GENRE, premise: lifePremise(), bible: lifeBible(), style: lifeStyle(), channel,
      targetWords: LIFE_TARGET_WORDS, autopilot: true, autoApprove: true, chaptersPerDay: 1, episodeChapters: 0,
      ttsVoice: LIFE_TTS_VOICE, voiceStyle: lifeVoiceStyle(), makeShort: false, autoPublish: false,
    })
    .returning({ id: series.id });
  const pilot = lifePilot();
  const pilotRows = pilot.map((p, i) => ({ seriesId: row.id, number: i + 1, title: p.title, outline: pilotOutline(p) }));
  await db().insert(chapters).values(pilotRows);
  console.log(`✔ #${row.id} Chuyện Đời Lắng Đọng (kênh ${channel}) + ${pilot.length} truyện thử nghiệm`);
  await notify(`🆕 Kênh <b>Chuyện Đời Lắng Đọng</b> — bộ #${row.id}, đã nạp ${pilot.length} truyện, bật tự chạy (3 ngày/truyện).`);
  await listSeries();
}

/**
 * Kênh lịch sử (CLI: render.ts "newhistory" hoặc "newhistory:<khoá kênh>"): 1 bộ = cả kênh, mỗi chương một video tài liệu độc lập,
 * nạp sẵn 20 đề tài, bật tự chạy ngay (daily.ts dispatch "historyauto:<id>" vào ngày kênh lịch sử — xem history-script.ts).
 */
export async function newHistorySeries(channel = "lich-su") {
  if (!/^[a-z0-9-]{1,24}$/.test(channel)) throw new Error(`Khoá kênh không hợp lệ: ${channel}`);

  assertCommonWriting({ channel });
  await loadSecrets(true);
  const [dup] = await db().select().from(series).where(sql`${series.genre} = ${HISTORY_GENRE} and ${series.channel} = ${channel}`);
  if (dup) {
    console.log(`• Kênh ${channel} đã có bộ lịch sử #${dup.id} ${dup.title} — bỏ qua`);
    return listSeries();
  }
  const [row] = await db()
    .insert(series)
    .values({
      title: "Sử Ký Kể Chuyện", genre: HISTORY_GENRE, premise: historyPremise(), bible: historyBible(), style: historyStyle(), channel,
      targetWords: HISTORY_TARGET_WORDS, autopilot: true, autoApprove: true, chaptersPerDay: 1, episodeChapters: 0,
      makeShort: false, autoPublish: false,
    })
    .returning({ id: series.id });
  const pilot = historyPilot();
  const pilotRows = pilot.map((t, i) => ({ seriesId: row.id, number: i + 1, title: t.title, outline: topicOutline(t) }));
  await db().insert(chapters).values(pilotRows);
  console.log(`✔ #${row.id} Sử Ký Kể Chuyện (kênh ${channel}) + ${pilot.length} đề tài`);
  await notify(`🆕 Kênh <b>Sử Ký Kể Chuyện</b> — bộ #${row.id}, đã nạp ${pilot.length} đề tài, bật tự chạy (daily tự viết/dựng/đăng vào ngày kênh lịch sử).`);
  await listSeries();
}

/**
 * Kênh bóng đá (CLI: render.ts "newfootball"): 1 bộ = cả kênh. Tạo ở trạng thái tắt tự chạy, tự duyệt, tự đăng và Short;
 * không đọc kho prompt nên thiếu seed không dừng kênh khác.
 */
export async function newFootballSeries() {
  await loadSecrets(true);
  const { created, id, title } = await createFootballSeriesOnce();
  if (!created) {
    console.log(`• Kênh ${FOOTBALL_CHANNEL_KEY} đã có bộ #${id} ${title} — bỏ qua`);

    return listSeries();
  }

  console.log(`✔ #${id} Bóng Đá Cà Khịa (kênh ${FOOTBALL_CHANNEL_KEY}) — chưa bật tự chạy`);
  await notify(`🆕 Kênh <b>Bóng Đá Cà Khịa</b> — bộ #${id}, chưa bật tự chạy.`);
  await listSeries();
}

function createFootballSeriesOnce() {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(hashtext('mts-newfootball'))`);
    const [duplicate] = await connection.select().from(series).where(sql`${series.genre} = ${FOOTBALL_GENRE} or ${series.channel} = ${FOOTBALL_CHANNEL_KEY}`);
    if (duplicate) {
      return { created: false, id: duplicate.id, title: duplicate.title };
    }

    const title = "Bóng Đá Cà Khịa";
    const [row] = await connection
      .insert(series)
      .values({
        title, genre: FOOTBALL_GENRE, premise: "Bản tin bóng đá sáng và tối, kèm video hài chọc quê đội bóng.", bible: "",
        channel: FOOTBALL_CHANNEL_KEY, targetWords: 1500, autopilot: false, autoApprove: false, chaptersPerDay: 2, episodeChapters: 0,
        voiceStyle: "", makeShort: false, autoPublish: false,
      })
      .returning({ id: series.id });

    return { created: true, id: row.id, title };
  });
}

/** Đổi ngôi kể sang "Ta" (CLI: render.ts "pov:5,6,7"). Chương đã viết giữ nguyên — chỉ áp từ chương viết sau. */
export async function firstPerson(ids: number[]) {
  await loadSecrets(true);
  const owners = await db().select().from(series).where(inArray(series.id, ids));
  owners.forEach(assertCommonWriting);
  for (const id of ids) {
    const done = await db().select({ n: sql<number>`count(*)::int` }).from(chapters).where(sql`${chapters.seriesId} = ${id} and ${chapters.content} <> ''`);

    await db().update(series).set({ style: firstPersonStyle() }).where(eq(series.id, id));
    console.log(`✔ #${id}: kể ngôi "Ta"${done[0]?.n ? ` (đã có ${done[0].n} chương viết theo ngôi cũ — giữ nguyên)` : ""}`);
  }
  await listSeries();
}

export async function listSeries() {
  await loadSecrets(true);
  const rows = await db()
    .select({
      id: series.id, title: series.title, genre: series.genre, channel: series.channel, autopilot: series.autopilot, perDay: series.chaptersPerDay,
      episode: series.episodeChapters, voice: series.ttsVoice, chapters: sql<number>`(select count(*)::int from ${chapters} where ${eq(chapters.seriesId, series.id)})`,
    })
    .from(series)
    .orderBy(asc(series.id));
  console.table(rows);
}

/** Lệnh CLI về bộ truyện (render.ts chuyển sang): trả promise của lệnh khớp, không khớp thì null. */
export function seriesCommand(arg: string): Promise<unknown> | null {
  if (arg.startsWith("newseries:")) return newSeries(arg.slice(10).split(","));
  if (arg === "newlife" || arg.startsWith("newlife:")) return newLifeSeries(arg.slice(8) || undefined);
  if (arg === "newhistory" || arg.startsWith("newhistory:")) return newHistorySeries(arg.slice(11) || undefined);
  if (arg === "newfootball") return newFootballSeries();

  if (arg.startsWith("footballauto:")) {
    const command = import("./football-auto").then((x) => x.footballAutoCommand(arg));

    return command;
  }

  if (arg.startsWith("historyscript:")) return import("./history-script").then((x) => x.writeHistoryScript(Number(arg.slice(14))));
  // Soát lại kịch bản lịch sử (sau khi chủ kênh sửa tay đoạn sai) rồi chốt — đạt thì gỡ cờ "chờ sửa".
  if (arg.startsWith("historyvideo:")) return import("./history-script").then((x) => x.buildHistoryVideo(Number(arg.slice(13))));
  if (arg.startsWith("factcheck:")) return import("./history-script").then((x) => x.recheckHistoryScript(arg.slice(10)));
  // Trọn vòng tự chạy kênh lịch sử: dựng lại video cũ chưa lên YouTube, hết thì viết đề tài mới rồi dựng — daily.ts dispatch lệnh này.
  if (arg.startsWith("historyauto:")) return import("./history-script").then((x) => x.historyAuto(Number(arg.slice(12))));
  if (arg.startsWith("pov:")) return firstPerson(arg.slice(4).split(",").map(Number));
  if (arg === "series") return listSeries();
  return null;
}
