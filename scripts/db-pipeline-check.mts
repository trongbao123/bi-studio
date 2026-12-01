// Kiểm tra hồi quy (chạy tay): 1 kết nối, 3 câu KHÔNG tham số chạy đồng thời x5 vòng trên DB thật, mỗi câu tối đa 6 giây.
// Pooler transaction Supabase + pipelining → treo (1/12/2026: 1/15 OK). Đúng phải 15/15. Chạy: pnpm exec tsx --env-file=.env.local scripts/db-pipeline-check.mts
process.env.DB_POOL_MAX = "1";
const { db } = await import("@/db");
const { sql } = await import("drizzle-orm");
const timeout = <T,>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, r) => setTimeout(() => r(new Error("treo > 6s")), 6000))]);
let ok = 0;
for (let round = 0; round < 5; round++) {
  const res = await Promise.allSettled([1, 2, 3].map(() => timeout(db().execute(sql`select 1`))));
  ok += res.filter((r) => r.status === "fulfilled").length;
}
console.log(`${ok}/15 OK`);
process.exit(ok === 15 ? 0 : 1);
