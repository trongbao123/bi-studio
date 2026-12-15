/** Chạy từ repo bằng tsx --tsconfig scripts/life-meta-preview.tsconfig.json --env-file=.env.local scripts/life-meta-preview.ts. */
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type VideoMeta } from "@/db/schema";
import { loadPromptPack } from "@/lib/prompts/store";
import { appendLifeTimestampLines, storedLifeTimestamps } from "@/lib/story/life-publication-meta";
import { ytKey } from "@/lib/youtube";
import { loadSecrets } from "@/lib/secrets";
import { lifeSegmentTimestampLines, segmentsFromCues, splitBody } from "../pipeline/description";
import { loadLifePublicationContext, videoMeta } from "../pipeline/prompts";
import { THUMB_IDS } from "../pipeline/thumb-plan";
import { closePreviewDatabase, db as previewDb } from "./life-meta-preview-db";
import { comparisonRivals, readPreviewRivals } from "./life-meta-preview-rivals";

/** Video và bộ ảnh chủ kênh đã chọn để đối chiếu. */
const VIDEO_ID = "6jZvUjRpk6M";
/** Thư mục bàn giao ngoài repo. */
const PREVIEW_DIR = "/tmp/lmr-preview";
/** Hai vòng đối chiếu sử dụng cùng bản chụp số liệu đối thủ. */
const RIVAL_SNAPSHOT = path.join(PREVIEW_DIR, "rivals-observed.json");
/** Bộ mã của bản chụp và danh sách video tiếng Việt. */
const TEXT_ENCODING = "utf8";
/** Bộ mẫu kèm ảnh chụp do chủ kênh cung cấp. */
const RIVAL_DIR = "/tmp/rivals";
/** Vòng 2 giữ nguyên ảnh, văn bản và bản chụp số liệu của vòng 1. */
const { values: previewOptions } = parseArgs({
  options: { v2: { type: "boolean" }, backgrounds: { type: "string" } },
});
/** Chọn tên và mẫu đối thủ của vòng hai. */
const secondRound = previewOptions.v2;
/** Tên tệp tách theo vòng để có thể so sánh sau mỗi lần sửa. */
const suffix = secondRound ? "-v2" : "";
/** Trạng thái của lần dựng hiện tại. */
const REPORT = path.join(PREVIEW_DIR, `out-meta${suffix}.md`);
/** Ngân sách thu metadata cho một lần so sánh. */
const MAX_RIVALS = 30;
/** Chạy lệnh bằng danh sách đối số. */
const execute = promisify(execFile);
/** Tên ảnh công khai tương ứng với ba biến thể A/B/C. */
const OUTPUT_THUMBNAILS = THUMB_IDS.map((_, index) => `thumb-new${suffix}-${index + 1}.jpg`);

/** Giới hạn nội dung lỗi công khai trong báo cáo. */
const ERROR_LIMIT = 800;
/** Timeout toàn bộ lô yt-dlp, tính bằng mili giây. */
const FETCH_TIMEOUT_MS = 240_000;

/** Snapshot tối thiểu cho ví dụ cùng đề tài và xếp hạng ảnh. */
const videoInfo = z.object({
  id: z.string(), channel_id: z.string(), title: z.string(), description: z.string(),
  upload_date: z.string(), view_count: z.number(), channel_follower_count: z.number().nullish(),
});

/** Không đưa token hoặc chuỗi kết nối vào báo cáo lỗi. */
function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const redacted = message.replace(/postgres(?:ql)?:\/\/\S+|Bearer\s+\S+/gi, "[ẩn]").slice(0, ERROR_LIMIT);

  return redacted;
}

/** Đọc lại số view/sub cùng lúc để so sánh các video trong bộ mẫu đã giao. */
async function fetchRivals(ownChannelId: string) {
  const listing = await readFile(path.join(RIVAL_DIR, "meta.txt"), TEXT_ENCODING);
  const listedIds = [...listing.matchAll(/^@@ ([\w-]{11}) \|/gm)].map(match => match[1]);
  const ids = new Set(listedIds);
  ids.delete(VIDEO_ID);
  const urls = [...ids].slice(0, MAX_RIVALS).map(id => `https://www.youtube.com/watch?v=${id}`);
  if (!urls.length) {
    throw new Error("Danh sách đối thủ trống.");
  }

  const fields = "%(.{id,title,channel_id,channel_follower_count,view_count,upload_date,description})j";
  const { stdout } = await execute("uvx", ["--python", "3.12", "yt-dlp", "--ignore-config", "--no-playlist", "--skip-download", "--socket-timeout", "15", "--retries", "1", "--print", fields, ...urls], { timeout: FETCH_TIMEOUT_MS });
  const observations = stdout.trim().split("\n").map(line => videoInfo.parse(JSON.parse(line)))
    .filter(row => ids.has(row.id) && row.channel_id !== ownChannelId);
  const observedAt = new Date().toISOString();
  await writeFile(RIVAL_SNAPSHOT, JSON.stringify({ observedAt, observations }, null, 2));

  return { observations, best: comparisonRivals({ observations, ownChannelId, observedAt }) };
}

/** Vòng đầu thu số liệu mới. Vòng sau đọc đúng bản chụp dùng cho bảng ảnh đầu tiên. */
async function previewRivals(ownChannelId: string) {
  if (secondRound) {
    const raw = await readFile(RIVAL_SNAPSHOT, TEXT_ENCODING);
    const snapshot: unknown = JSON.parse(raw);
    const rivals = readPreviewRivals({ snapshot, ownChannelId });

    return rivals;
  }

  const rivals = await fetchRivals(ownChannelId);

  return rivals;
}

/** Mỗi ô giữ nguyên ngắt dòng của mô tả YouTube. */
function tableCell(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("|", "&#124;").replace(/\r?\n/g, "<br>");
}

/** Trường công khai đã lưu hoặc vừa tạo. */
type DisplayMeta = Pick<VideoMeta, "title" | "description" | "tags">;

/** Xuất đồng thời hai bản để đối chiếu đúng từng trường. */
function comparisonMarkdown(oldMeta: DisplayMeta, newMeta: DisplayMeta): string {
  const rows = [
    ["Tiêu đề", oldMeta.title, newMeta.title],
    ["Mô tả", oldMeta.description, newMeta.description],
    ["Tag", oldMeta.tags.join(", "), newMeta.tags.join(", ")],
  ];
  const markdown = [`# So sánh metadata · ${VIDEO_ID}`, "", "| Trường | Đang đăng | Bản thử |", "|---|---|---|", ...rows.map(row => `| ${row.map(tableCell).join(" | ")} |`), ""].join("\n");

  return markdown;
}

/** Bố cục đọc theo hàng: ảnh cũ, A, B / C, đối thủ thứ nhất, đối thủ thứ hai. */
async function writeContactSheet(rivalIds: string[]) {
  if (rivalIds.length !== 2) {
    throw new Error("Thiếu hai đối thủ có số người đăng ký công khai để ghép ảnh.");
  }

  const source = (id: string) => path.join(RIVAL_DIR, `th-${id}.jpg`);
  const files = [source(VIDEO_ID), ...OUTPUT_THUMBNAILS.map(name => path.join(PREVIEW_DIR, name)), ...rivalIds.map(source)];
  const tiles = files.map((_, i) => `[${i}:v]scale=480:270:force_original_aspect_ratio=increase,crop=480:270,setsar=1[t${i}]`);
  const layout = "0_0|480_0|960_0|0_270|480_270|960_270";
  const grid = files.map((_, i) => `[t${i}]`).join("") + `xstack=inputs=6:layout=${layout}[sheet]`;
  const filters = [...tiles, grid].join(";");
  const output = path.join(PREVIEW_DIR, `thumb-compare${suffix}.jpg`);
  await execute("ffmpeg", ["-y", "-nostdin", "-loglevel", "error", ...files.flatMap(file => ["-i", file]), "-filter_complex", filters, "-map", "[sheet]", "-frames:v", "1", "-q:v", "2", output]);
}

/** Lấy video cùng truyện và ID kênh liên kết, chỉ qua adapter đọc. */
async function readPreviewSource() {
  if (!Object.is(db(), previewDb())) {
    throw new Error("Cần chạy với --tsconfig scripts/life-meta-preview.tsconfig.json để dùng kết nối READ ONLY.");
  }

  const [row] = await db().select({ video: videos, chapter: chapters, channelSeries: series }).from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.youtubeVideoId, VIDEO_ID));
  if (!row?.video.meta) {
    throw new Error(`Không có metadata của video ${VIDEO_ID}.`);
  }

  const { video, chapter, channelSeries } = row;
  const [config] = await db().select({ id: sql<string>`${appSettings.value}->>'channelId'` }).from(appSettings)
    .where(eq(appSettings.key, ytKey(channelSeries.channel)));
  if (!config?.id) {
    throw new Error("Cấu hình kênh thiếu YouTube channel ID.");
  }

  return { video, chapter, channelSeries, previous: row.video.meta, ownChannelId: config.id };
}

/** Dựng bản so sánh bằng tuyến SEO và tuyến ảnh đang cấu hình cho Studio. */
async function preview(notes: string[]) {
  const { video, chapter, channelSeries, previous, ownChannelId } = await readPreviewSource();

  await loadSecrets();
  await loadPromptPack();
  const publication = await loadLifePublicationContext(channelSeries.channel);
  const learned = publication.playbook;
  const rivals = await previewRivals(ownChannelId).catch(error => {
    notes.push(`Thiếu số liệu để ghép ảnh đối thủ. ${errorMessage(error)}`);
    return { observations: [], best: [] };
  });
  const byTitle = learned.examples.map(example => [example.title, example] as const);
  const examples = new Map(byTitle);
  for (const { title, description } of rivals.observations) {
    examples.set(title, { title, description });
  }
  const playbook = { ...learned, examples: [...examples.values()] };
  const timestamps = storedLifeTimestamps(previous.description);
  const meta = await videoMeta({ series: channelSeries, chapter, publication: { ...publication, playbook, timestamps } });
  const scenes = video.progress.scenes?.long ?? [];
  if (!timestamps.length && scenes.length) {
    const seconds = Math.max(...scenes.map(scene => scene.end));
    const lines = await lifeSegmentTimestampLines(segmentsFromCues(scenes, seconds));
    meta.description = appendLifeTimestampLines({ description: meta.description, lines });
  }
  const { credit } = splitBody(previous.description);
  meta.description += credit;
  await writeFile(path.join(PREVIEW_DIR, `meta-new${suffix}.md`), comparisonMarkdown(previous, meta));
  const workspace = await mkdtemp(path.join(PREVIEW_DIR, ".render-"));
  try {
    const { lifeThumbnails } = await import("../pipeline/render");
    const directory = previewOptions.backgrounds;
    const backgrounds = directory ? {
      a: path.join(directory, "thumb-a.jpg"),
      b: path.join(directory, "thumb-b.jpg"),
      c: path.join(directory, "thumb-c.jpg"),
    } : undefined;
    const thumbs = await lifeThumbnails({ backgrounds, dir: workspace, m: meta, title: meta.title, number: chapter.number, thumbnailRules: playbook.thumbnailRules, log: message => notes.push(message) });
    for (const thumb of thumbs) {
      const target = path.join(PREVIEW_DIR, OUTPUT_THUMBNAILS[THUMB_IDS.indexOf(thumb.id)]);
      await copyFile(thumb.file, target + ".part");
      await rename(target + ".part", target);
    }
    if (thumbs.length !== THUMB_IDS.length) {
      throw new Error(`Chỉ dựng được ${thumbs.length}/${THUMB_IDS.length} thumbnail.`);
    }

    if (secondRound) {
      const captions = thumbs.map(thumb => `- **${thumb.id.toUpperCase()}** ${thumb.caption}`);
      const metadata = comparisonMarkdown(previous, meta);
      const markdown = [metadata, "## Chữ trên ảnh", "", ...captions, ""].join("\n");
      await writeFile(path.join(PREVIEW_DIR, `meta-new${suffix}.md`), markdown);
    }

    await writeContactSheet(rivals.best);
    notes.push(`Ảnh ghép theo hàng: cũ, A, B / C, ${rivals.best.join(", ")}.`);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

/** Ghi kết quả từng bước và loại bỏ ảnh sót từ lần chạy trước. */
async function main() {
  const notes: string[] = [];

  await mkdir(PREVIEW_DIR, { recursive: true });
  await writeFile(REPORT, "# Preview\n\nĐang dựng lại metadata và thumbnail.\n");
  for (const filename of [`meta-new${suffix}.md`, `thumb-compare${suffix}.jpg`, ...OUTPUT_THUMBNAILS]) {
    await rm(path.join(PREVIEW_DIR, filename), { force: true });
  }
  try {
    await preview(notes);
    notes.unshift("Đã dựng metadata, ba thumbnail và ảnh ghép.");
  } catch (error) {
    notes.unshift(`Preview chưa hoàn tất. ${errorMessage(error)}`);
    process.exitCode = 1;
  } finally {
    await writeFile(REPORT, ["# Preview", "", ...notes, ""].join("\n"));
    await closePreviewDatabase();
  }
}

void main().catch(error => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
