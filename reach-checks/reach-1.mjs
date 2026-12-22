import postgres from "postgres";

const MIN_VIDEOS_PER_SLOT = 2;

const VN_OFFSET_MS = 7 * 3_600_000;

const SETTLE_DAYS = 3;

const url = process.env.DB_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("thiếu DB_URL");
  process.exit(77);
}

const isLocal = url.includes("localhost");
const sslMode = isLocal ? false : "require";
const sql = postgres(url, { prepare: false, max: 1, ssl: sslMode });
try {
  const [stored, eligible] = await sql.begin("read only", async (tx) => {
    const settings = await tx`select value from app_settings where key = 'yt_views_first2d'`;
    const videos = await tx`
      select count(*)::int as total from videos v
        join chapters c on c.id = v.chapter_id join series s on s.id = c.series_id
       where s.channel in ('chuyen-doi', 'lich-su') and v.youtube_video_id is not null
         and v.publish_at <= now() - ${SETTLE_DAYS} * interval '1 day'
         and v.meta->'shortClip' is null and v.meta->'compilation' is null`;
    const storedViews = settings[0]?.value ?? {};

    return [storedViews, videos[0].total];
  });
  const slots = new Map();
  for (const entry of Object.values(stored)) {
    const isActive = ["chuyen-doi", "lich-su"].includes(entry?.channel);
    const isCounted = isActive && typeof entry.views === "number";
    if (!isCounted) {
      continue;
    }

    const shifted = new Date(entry.publishedAt + VN_OFFSET_MS);
    const key = `${String(shifted.getUTCHours()).padStart(2, "0")}:${String(shifted.getUTCMinutes()).padStart(2, "0")}`;
    slots.set(key, (slots.get(key) ?? 0) + 1);
  }
  const qualifying = [...slots.values()].filter((count) => count >= MIN_VIDEOS_PER_SLOT).length;
  console.log(`REACH_COUNT=${qualifying} TOTAL=${eligible} SOURCE=prod-ro`);
} finally {
  await sql.end({ timeout: 5 });
}
