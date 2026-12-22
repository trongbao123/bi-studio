import postgres from "postgres";
import { INSIGHTS_SNAPSHOT_KEY } from "@/lib/video-insights-snapshot";

/** Mã thoát khi có video đã đăng có cả CTR và giữ chân phút 2 trong snapshot (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không video nào có đủ cả hai số (reach trượt). */
const EXIT_EMPTY = 1;

/** Mã thoát BLOCKED theo quy ước reach-checks khi thiếu nguồn dữ liệu. */
const EXIT_BLOCKED = 77;

/** Chuỗi kết nối cùng thứ tự ưu tiên với `src/db/index.ts`; chỉ đọc từ env, không in ra. */
const connectionUrl = process.env.DB_URL ?? process.env.DATABASE_URL ?? "";

if (!connectionUrl) {
  console.log("BLOCKED: thiếu DB_URL/DATABASE_URL (DB prod chỉ đọc)");
  process.exit(EXIT_BLOCKED);
}

/** Kết nối một-kết-nối cho transaction READ ONLY. */
const client = postgres(connectionUrl, { max: 1, prepare: false, ssl: "require" });

/** Snapshot insights thô, đọc trong transaction READ ONLY nên DB từ chối mọi câu ghi. */
const snapshotValue = await client
  .begin("read only", async transaction => {
    const [snapshotRow] = await transaction<{ value: Record<string, { ctr?: number | null; min2?: number | null }> | null }[]>`
      select value from app_settings where key = ${INSIGHTS_SNAPSHOT_KEY}`;

    return snapshotRow?.value ?? {};
  })
  .finally(() => client.end());

/** Các mục snapshot. */
const entries = Object.values(snapshotValue);

/** Số video có đủ CTR và giữ chân phút 2. */
const reached = entries.filter(entry => typeof entry.ctr === "number" && typeof entry.min2 === "number").length;

/** Mã thoát theo kết quả đếm. */
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${reached} TOTAL=${entries.length} SOURCE=prod-ro`);
process.exit(exitCode);
