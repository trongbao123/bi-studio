// GỘP dữ liệu Neon cũ vào Supabase đang chạy (Neon free khoá từ 23/11/2026 — chạy khi Neon mở lại).
// Chạy: pnpm db:migrate-neon [--dry]   Nguồn: NEON_DATABASE_URL · Đích: DB_URL ?? DATABASE_URL (đọc .env.local nếu có).
// KHÔNG xoá, KHÔNG ghi đè: dòng cũ nhận id mới (sequence ≥ 10000, không trùng release `video-<id>` cũ của dòng MỚI), một transaction.
import { existsSync, readFileSync } from "node:fs";
import postgres from "postgres";
import type { VideoMeta } from "@/db/schema";
import { importedVideoStatus, planChapter, planSeries, remapSetting, remapVideoMeta, type ChapterRow, type IdMaps, type SeriesRow } from "./neon-merge";

type Row = Record<string, unknown>;
type Sql = postgres.Sql | postgres.TransactionSql;

function loadEnvLocal() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "");
  }
}

const sslFor = (url: string) => (url.includes("localhost") || url.includes("127.0.0.1") ? false : "require");

/** Tham số JSON gửi dạng chuỗi rồi ép `::text::jsonb` trong SQL — `sql.json()` của postgres-js hỏng khi `prepare: false`
 *  (tự kiểm neon-merge 28/11/2026: "Received an instance of Object"), còn ép thẳng `::jsonb` thì bị mã hoá JSON hai lần. */
const jsonText = (v: unknown) => (v == null ? null : JSON.stringify(v));

/** Chèn một dòng (bỏ `id` để sequence cấp id mới), cột json/jsonb gửi qua `jsonText`; trả id mới. */
async function insertRow(tx: Sql, table: string, row: Row, jsonCols: Set<string>): Promise<number> {
  const cols = Object.keys(row).filter((k) => k !== "id");
  const params = cols.map((k) => (jsonCols.has(k) ? jsonText(row[k]) : row[k])) as postgres.ParameterOrJSON<never>[];
  const placeholders = cols.map((k, i) => (jsonCols.has(k) ? `$${i + 1}::text::jsonb` : `$${i + 1}`));
  const [inserted] = await tx.unsafe(`insert into "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) values (${placeholders.join(", ")}) returning id`, params);
  return inserted.id as number;
}

async function jsonColumns(tx: Sql, table: string) {
  const rows = await tx`select column_name from information_schema.columns where table_schema = 'public' and table_name = ${table} and data_type in ('json','jsonb')`;
  return new Set(rows.map((r) => r.column_name as string));
}

/** Cài đặt (đổi khoá theo id bộ mới, cài đặt mới thắng) + ai_usage + địa danh (chỉ thêm phần còn thiếu); trả số cài đặt đã ghi. */
async function mergeSettings(tx: Sql, o: { oldSettings: Row[]; oldUsage: Row[]; oldPlaces: Row[]; seriesMap: Map<number, number> }): Promise<number> {
  const { oldSettings, oldUsage, oldPlaces } = o;
  const maps = { series: o.seriesMap };
  let settings = 0;
  for (const s of oldSettings) {
    const [cur] = await tx`select value from app_settings where key = ${s.key as string}`;
    const plan = remapSetting(s.key as string, s.value, maps.series, cur?.value ?? null);
    if (!plan) continue;
    const settingJson = jsonText(plan.value);
    const done = plan.overwrite
      ? await tx`insert into app_settings (key, value) values (${plan.key}, ${settingJson}::text::jsonb) on conflict (key) do update set value = excluded.value returning key`
      : await tx`insert into app_settings (key, value) values (${plan.key}, ${settingJson}::text::jsonb) on conflict (key) do nothing returning key`;
    settings += done.length;
  }
  for (const u of oldUsage) await tx`insert into ai_usage ${tx(u)} on conflict (day, model) do nothing`;
  for (const p of oldPlaces) await tx`insert into places ${tx(p)} on conflict (query) do nothing`;
  return settings;
}

/** Dấu "đã gộp Neon" trong app_settings — có rồi thì không gộp lại. */
export const MERGED_KEY = "neon_merged";

/** Gộp Neon (`srcUrl`) vào Supabase (`dstUrl`) trong một transaction; `dry` = in kế hoạch rồi huỷ. */
export async function mergeNeon(srcUrl: string, dstUrl: string, dry: boolean): Promise<"merged" | "skipped" | "dry"> {
  if (srcUrl === dstUrl) throw new Error("Nguồn và đích trùng nhau");
  let alreadyMerged = false;
  const src = postgres(srcUrl, { max: 1, ssl: sslFor(srcUrl), prepare: false });
  const dst = postgres(dstUrl, { max: 1, ssl: sslFor(dstUrl), prepare: false });
  try {
    const [oldSeries, oldChapters, oldVideos, oldSettings, oldUsage, oldPlaces] = await Promise.all([
      src`select * from series order by id`, src`select * from chapters order by id`, src`select * from videos order by id`,
      src`select * from app_settings`, src`select * from ai_usage`, src`select * from places`,
    ]);
    console.log(`Neon: ${oldSeries.length} bộ, ${oldChapters.length} chương, ${oldVideos.length} video, ${oldSettings.length} cài đặt, ${oldUsage.length} ai_usage, ${oldPlaces.length} địa danh`);

    await dst.begin(async (tx) => {
      // Chống gộp hai lần (nhân đôi dữ liệu cũ): dấu ghi trong CÙNG transaction, khoá dòng để hai job chạy song song không cùng gộp.
      const [done] = await tx`select value from app_settings where key = ${MERGED_KEY} for update`;
      if (done) {
        console.log(`• Đã gộp Neon lúc ${JSON.stringify(done.value)} — bỏ qua (xoá dòng app_settings "${MERGED_KEY}" nếu thật sự muốn gộp lại).`);
        alreadyMerged = true;
        return;
      }
      const curSeries = (await tx`select id, genre, channel, title from series`) as unknown as SeriesRow[];
      const curChapters = (await tx`select id, series_id as "seriesId", number, title from chapters`) as unknown as ChapterRow[];
      const seriesPlan = planSeries(oldSeries as unknown as SeriesRow[], curSeries);
      const maps: IdMaps = { series: new Map(), chapters: new Map(), videos: new Map() };
      const json = { series: await jsonColumns(tx, "series"), chapters: await jsonColumns(tx, "chapters"), videos: await jsonColumns(tx, "videos") };

      for (const s of oldSeries) {
        const target = seriesPlan.get(s.id as number);
        if (target != null) {
          maps.series.set(s.id as number, target);
          console.log(`  bộ cũ #${s.id} ${s.title} → gộp vào bộ #${target}`);
          continue;
        }
        // Bộ không còn chạy (kênh tu tiên cũ…): thêm vào ở trạng thái TẮT tự chạy.
        const newId = await insertRow(tx, "series", { ...s, autopilot: false }, json.series);
        maps.series.set(s.id as number, newId);
        console.log(`  bộ cũ #${s.id} ${s.title} → thêm mới #${newId} (tắt autopilot)`);
      }

      const mergedSeries = new Set(oldSeries.filter((s) => seriesPlan.get(s.id as number) != null).map((s) => s.id as number));
      let reused = 0;
      for (const c of oldChapters) {
        const targetSeries = maps.series.get(c.series_id as number)!;
        const plan = planChapter({ id: c.id as number, seriesId: c.series_id as number, number: c.number as number, title: c.title as string }, targetSeries, mergedSeries.has(c.series_id as number), curChapters);
        if (plan.kind === "reuse") {
          maps.chapters.set(c.id as number, plan.targetId);
          reused++;
          continue;
        }
        maps.chapters.set(c.id as number, await insertRow(tx, "chapters", { ...c, series_id: plan.seriesId, number: plan.number }, json.chapters));
      }
      console.log(`  chương: ${oldChapters.length - reused} thêm mới, ${reused} trùng tên → dùng chương đang có`);

      // Lượt 1 chèn video để có bản đồ id; lượt 2 đổi id trong meta (bản gộp trỏ tới video khác).
      for (const v of oldVideos) {
        const { status, error } = importedVideoStatus(v.status as string);
        maps.videos.set(v.id as number, await insertRow(tx, "videos", { ...v, chapter_id: maps.chapters.get(v.chapter_id as number)!, status, error: error ?? v.error }, json.videos));
      }
      for (const v of oldVideos) {
        const meta = remapVideoMeta(v.meta as VideoMeta | null, maps);
        if (meta) await tx`update videos set meta = ${jsonText(meta)}::text::jsonb where id = ${maps.videos.get(v.id as number)!}`;
      }
      console.log(`  video: ${oldVideos.length} thêm mới (dở dang → failed, không tự render)`);

      const settings = await mergeSettings(tx, { oldSettings, oldUsage, oldPlaces, seriesMap: maps.series });
      console.log(`  cài đặt: ${settings} ghi (cài đặt mới luôn được giữ) · ai_usage/địa danh: thêm phần còn thiếu`);

      if (dry) throw new DryRun();
      await tx`insert into app_settings (key, value) values (${MERGED_KEY}, ${JSON.stringify({ at: new Date().toISOString(), videos: oldVideos.length })}::text::jsonb)`;
    });
    if (!alreadyMerged) console.log("✔ Đã gộp xong dữ liệu Neon vào Supabase.");
    return alreadyMerged ? "skipped" : "merged";
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
    console.log("(--dry) Chạy thử xong — đã HUỶ transaction, Supabase không đổi.");
    return "dry";
  } finally {
    await src.end({ timeout: 2 });
    await dst.end({ timeout: 2 });
  }
}

/** Ném ra cuối transaction ở chế độ --dry để huỷ mọi thay đổi sau khi in kế hoạch. */
class DryRun extends Error {}

async function main() {
  loadEnvLocal();
  const srcUrl = process.env.NEON_DATABASE_URL;
  const dstUrl = process.env.DB_URL ?? process.env.DATABASE_URL;
  if (!srcUrl || !dstUrl) throw new Error("Thiếu NEON_DATABASE_URL hoặc DB_URL/DATABASE_URL");
  await mergeNeon(srcUrl, dstUrl, process.argv.includes("--dry"));
}

// CLI: tsx pipeline/migrate-neon.ts [--dry] — import (selftest) không tự chạy.
if (process.argv[1]?.endsWith("migrate-neon.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
