// Bật nhãn "nội dung tổng hợp" (status.containsSyntheticMedia) cho video/Short ĐÃ đăng trước khi upload mới tự gắn nhãn.
// Chạy: `pnpm exec tsx pipeline/youtube-ai-label.ts` (chỉ liệt kê, không ghi) · thêm `--apply` để ghi thật.
// Mỗi video: videos.list (part=status, 1 unit) → videos.update part=status (50 unit) với status cũ GIỮ NGUYÊN + nhãn.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { companionUploads } from "@/lib/companion-schedule";
import { loadSecrets } from "@/lib/secrets";
import { loadPromptPack } from "@/lib/prompts/store";
import { channelToken } from "@/lib/youtube";
import { preserveStatusWithAiLabel, type YoutubeListedStatus } from "@/lib/youtube-status";

const API = "https://www.googleapis.com/youtube/v3/videos";

async function listedStatus(token: string, youtubeId: string): Promise<YoutubeListedStatus | null> {
  const res = await fetch(`${API}?part=status&id=${youtubeId}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`videos.list ${res.status} ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { items?: { status?: YoutubeListedStatus }[] };
  return body.items?.[0]?.status ?? null;
}

async function applyLabel(token: string, youtubeId: string, status: ReturnType<typeof preserveStatusWithAiLabel>) {
  const res = await fetch(`${API}?part=status`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: youtubeId, status }),
  });
  if (!res.ok) throw new Error(`videos.update ${res.status} ${(await res.text()).slice(0, 200)}`);
}

export async function main(apply: boolean) {
  await loadSecrets(true);
  await loadPromptPack();
  const rows = await db()
    .select({ long: videos.youtubeVideoId, short: videos.youtubeShortId, meta: videos.meta, channel: series.channel })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId));
  const tokens = new Map<string, string>();
  for (const row of rows) {
    const ids = [...(row.long ? [row.long] : []), ...companionUploads(row.meta, row.short).map((clip) => clip.id)];
    for (const id of new Set(ids)) {
      const token = tokens.get(row.channel) ?? await channelToken(row.channel);
      tokens.set(row.channel, token);
      try {
        const listed = await listedStatus(token, id);
        if (!listed) { console.log(`${row.channel} ${id}: không thấy trên YouTube — bỏ qua`); continue; }
        const next = preserveStatusWithAiLabel(listed);
        console.log(`${row.channel} ${id}: ${apply ? "ghi" : "sẽ ghi"} ${JSON.stringify(next)}`);
        if (apply) await applyLabel(token, id, next);
      } catch (error) {
        console.warn(`${row.channel} ${id}: lỗi — ${error instanceof Error ? error.message : error}`);
      }
    }
  }
}

// Chạy trực tiếp bằng tsx; trên Actions gọi qua render.ts "ailabel" / "ailabel:apply" (token YouTube chỉ giải mã được ở runner).
if (process.argv[1]?.endsWith("youtube-ai-label.ts")) main(process.argv.includes("--apply")).then(() => process.exit(0));
