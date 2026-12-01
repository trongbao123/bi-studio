// Kiểm tra CHỈ ĐỌC: liệt kê video có jsonb sai hình dạng (nguyên nhân "e is not iterable" ở màn Studio),
// video id >= 10000 và chương number < 0. Không ghi/xoá. Chạy: pnpm exec tsx --env-file=.env.local scripts/audit-json-shapes.mts
process.env.DB_POOL_MAX = "1";
const { db } = await import("@/db");
const { sql } = await import("drizzle-orm");

type Row = Record<string, unknown>;
const run = async (q: ReturnType<typeof sql>) => (await db().execute(q)) as unknown as Row[];
const ids = (rows: Row[]) => rows.map((r) => r.id).join(", ") || "(không)";

// Kiểu jsonb đúng của từng đường dẫn; null/thiếu coi như hợp lệ cho trường tuỳ chọn, riêng steps.*.log phải là array.
const checks: { label: string; where: ReturnType<typeof sql> }[] = [
  { label: "progress.steps không phải object", where: sql`jsonb_typeof(progress->'steps') is distinct from 'object'` },
  {
    label: "progress.steps.*.log không phải array",
    where: sql`jsonb_typeof(progress->'steps') = 'object' and exists (select 1 from jsonb_each(progress->'steps') s where jsonb_typeof(s.value->'log') is distinct from 'array')`,
  },
  {
    label: "progress.scenes.long/short không phải array",
    where: sql`progress ? 'scenes' and jsonb_typeof(progress->'scenes') is distinct from 'null' and (jsonb_typeof(progress->'scenes'->'long') is distinct from 'array' or jsonb_typeof(progress->'scenes'->'short') is distinct from 'array')`,
  },
  {
    label: "progress.i2v.clips không phải array",
    where: sql`progress ? 'i2v' and jsonb_typeof(progress->'i2v') is distinct from 'null' and jsonb_typeof(progress->'i2v'->'clips') is distinct from 'array'`,
  },
  {
    label: "meta.seo.titleOptions không phải array",
    where: sql`meta->'seo' ? 'titleOptions' and jsonb_typeof(meta->'seo'->'titleOptions') is distinct from 'array'`,
  },
  {
    label: "meta.seo.keywords không phải array",
    where: sql`meta->'seo' ? 'keywords' and jsonb_typeof(meta->'seo'->'keywords') is distinct from 'array'`,
  },
];

for (const c of checks) {
  const rows = await run(sql`select id from videos where ${c.where} order by id`);
  console.log(`${c.label}: ${rows.length} — id: ${ids(rows)}`);
}
const high = await run(sql`select id, status from videos where id >= 10000 order by id`);
console.log(`video id >= 10000: ${high.length} — ${high.map((r) => `${r.id}(${r.status})`).join(", ") || "(không)"}`);
const neg = await run(sql`select id, series_id, number from chapters where number < 0 order by id`);
console.log(`chương number < 0: ${neg.length} — ${neg.map((r) => `#${r.id}(series ${r.series_id}, n=${r.number})`).join(", ") || "(không)"}`);
process.exit(0);
