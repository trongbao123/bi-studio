import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { chapters, series, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { channelProfile } from "@/lib/channel-profile";
import { QC_CRITERIA, type QcCriterion } from "@/lib/crew/qc-types";
import { DETECTIVE_CHANNEL_KEY, DETECTIVE_GENRE } from "@/lib/detective/detective-story";
import { loadSecrets } from "@/lib/secrets";
import { newVideoFormat } from "@/lib/story/visual-format";

const run = promisify(execFile);

const MIN_DURATION_SEC = 3600;
const YOUTUBE_TITLE_MAX_CHARS = 100;
const MUSIC_CREDIT = "Kevin MacLeod";
const LONG_ASSET = "long.mp4";
const THUMBNAIL_ASSET = "thumbnail.jpg";
const RENDERED_ASSET = "video.mp4";
const IMPORT_LOCK = "detective-import";
const RELEASE_LIST_MAX_BYTES = 67_108_864;
const ALL_RELEASES_FILTER = ".[] | {id, tag: .tag_name, assets: [.assets[] | {id, name}]}";

const manifestSchema = z.object({
  release: z.string().trim().min(1),
  title: z.string().trim().min(1).max(YOUTUBE_TITLE_MAX_CHARS, `Tiêu đề quá ${YOUTUBE_TITLE_MAX_CHARS} ký tự của YouTube.`),
  outline: z.string().trim().min(1),
  content: z.string().trim().min(1),
  description: z.string().trim().refine((text) => text.includes(MUSIC_CREDIT), `Mô tả thiếu ghi công nhạc nền (${MUSIC_CREDIT}).`),
  tags: z.array(z.string().trim().min(1)).min(1),
  durationSec: z.number().int().min(MIN_DURATION_SEC, "Video phải dài từ 1 tiếng."),
});

/** Thông tin một video đã dựng, do bộ dựng 2D ghi ra. */
export type DetectiveManifest = z.infer<typeof manifestSchema>;

interface ReleaseAsset {
  id: number;
  name: string;
}

type DetectiveAssets = Record<typeof LONG_ASSET | typeof THUMBNAIL_ASSET, number>;

/**
 * Kiểm bộ mô tả trước khi ghi gì vào DB.
 * @param input - nội dung file mô tả
 * @returns bộ mô tả hợp lệ
 * @throws ZodError khi thiếu trường, video dưới 1 tiếng hoặc thiếu ghi công nhạc
 */
export const parseDetectiveManifest = (input: unknown): DetectiveManifest => manifestSchema.parse(input);

/**
 * Chọn bản dài và ảnh bìa trong release, bỏ file trung gian của bộ dựng.
 * @param listed - mọi file của release
 * @returns mã file theo tên web dùng
 * @throws Error khi thiếu một trong hai file
 */
export function pickDetectiveAssets(listed: readonly ReleaseAsset[]): DetectiveAssets {
  const idOf = (name: string) => {
    const found = listed.find((asset) => asset.name === name);
    if (!found) {
      throw new Error(`Release thiếu ${name}.`);
    }

    return found.id;
  };

  return { [LONG_ASSET]: idOf(RENDERED_ASSET), [THUMBNAIL_ASSET]: idOf(THUMBNAIL_ASSET) };
}

interface DetectiveVideo {
  manifest: DetectiveManifest;
  assets: DetectiveAssets;
  chapterId: number;
}

/**
 * Hàng video chờ duyệt. QC ghi "AI tắt", không có điểm: chủ kênh duyệt tay được, máy không đủ bằng chứng để tự đăng.
 * @param video - bộ mô tả, file và chương chứa video
 * @returns giá trị để ghi vào bảng videos
 */
export function detectiveVideoRow({ manifest, assets, chapterId }: DetectiveVideo) {
  const { title, description, tags, durationSec } = manifest;
  const emptyScores = QC_CRITERIA.map((criterion) => [criterion, null] as const);
  const byCriterion = Object.fromEntries(emptyScores) as Record<QcCriterion, null>;

  return {
    chapterId,
    status: "awaiting_approval",
    visualFormat: newVideoFormat({ channel: DETECTIVE_CHANNEL_KEY, genre: DETECTIVE_GENRE }),
    durationSec,
    assets,
    meta: { title, description, tags, shortTitle: "", shortDescription: "" },
    qc: {
      machinePass: true, sourceAssetId: assets[LONG_ASSET], score: null, decision: "approval", byCriterion,
      aiCoverage: 0, aiUnavailable: "disabled", rounds: 0, issues: [],
    },
  } satisfies typeof videos.$inferInsert;
}

const detectiveSeriesRow = () => ({
  title: channelProfile(DETECTIVE_CHANNEL_KEY).youtubeTitle ?? DETECTIVE_GENRE,
  genre: DETECTIVE_GENRE,
  channel: DETECTIVE_CHANNEL_KEY,
  premise: "Truyện trinh thám kể bằng hình 2D, mỗi video từ 1 tiếng.",
  bible: "Mỗi video là một hoặc vài vụ án trọn vẹn, không nối mạch với video khác.",
  autopilot: false,
  autoApprove: false,
  makeShort: false,
  autoPublish: false,
}) satisfies typeof series.$inferInsert;

interface ImportedVideo {
  seriesId: number;
  chapterId: number;
  videoId: number;
}

/**
 * Ghi bộ (nếu chưa có), chương và video trong một giao dịch: lỗi ở đâu thì không còn hàng nào.
 * Hai lượt nhập cùng lúc xếp hàng qua khoá advisory nên không tạo trùng bộ hay số chương.
 * @param request - bộ mô tả đã kiểm và mã file
 * @returns mã bộ, chương và video mới
 * @throws Error khi bản dài này đã nhập
 */
export async function importDetectiveVideo({ manifest, assets }: Omit<DetectiveVideo, "chapterId">): Promise<ImportedVideo> {
  return withReservedTransaction(async (connection) => {
    await connection.execute(sql`select pg_advisory_xact_lock(hashtext(${IMPORT_LOCK}))`);
    const longAssetId = String(assets[LONG_ASSET]);
    const imported = await connection.select({ id: videos.id }).from(videos).where(sql`${videos.assets}->>${LONG_ASSET}::text = ${longAssetId}`);
    if (imported.length > 0) {
      throw new Error(`Bản dựng này đã nhập rồi: video #${imported[0].id}.`);
    }

    const existing = await connection.select({ id: series.id }).from(series).where(eq(series.channel, DETECTIVE_CHANNEL_KEY)).orderBy(series.id).limit(1);
    const [owner] = existing.length > 0 ? existing : await connection.insert(series).values(detectiveSeriesRow()).returning({ id: series.id });
    const [last] = await connection.select({ number: sql<number>`coalesce(max(${chapters.number}), 0)::int` }).from(chapters).where(eq(chapters.seriesId, owner.id));
    const { title, outline, content } = manifest;
    const [chapter] = await connection.insert(chapters)
      .values({ seriesId: owner.id, number: last.number + 1, title, outline, content, status: "approved" })
      .returning({ id: chapters.id });
    const row = detectiveVideoRow({ manifest, assets, chapterId: chapter.id });
    const [video] = await connection.insert(videos).values(row).returning({ id: videos.id });

    return { seriesId: owner.id, chapterId: chapter.id, videoId: video.id };
  });
}

interface RenderedRelease {
  id: number;
  tag: string;
  assets: ReleaseAsset[];
}

async function requireRenderedRelease({ repo, tag }: { repo: string; tag: string }): Promise<RenderedRelease> {
  const endpoint = `repos/${repo}/releases?per_page=100`;
  const { stdout } = await run("gh", ["api", "--paginate", endpoint, "--jq", ALL_RELEASES_FILTER], { maxBuffer: RELEASE_LIST_MAX_BYTES });
  const lines = stdout.split("\n").filter(Boolean);
  const releases = lines.map((line) => JSON.parse(line) as RenderedRelease);
  const found = releases.find((release) => release.tag === tag);
  if (!found) {
    throw new Error(`Không thấy release ${tag} trong ${repo}.`);
  }

  return found;
}

async function renameReleaseForPublishing({ repo, releaseId, videoId }: { repo: string; releaseId: number; videoId: number }): Promise<void> {
  const tag = `video-${videoId}`;
  const args = ["api", "-X", "PATCH", `repos/${repo}/releases/${releaseId}`, "-f", `tag_name=${tag}`, "-f", `name=${tag}`];
  try {
    await run("gh", args);
  } catch (error) {
    const command = args.join(" ");
    throw new Error(`Đã nhập video #${videoId} nhưng chưa đổi được tag release. Chạy lại: gh ${command}`, { cause: error });
  }
}

async function importFromManifest(file: string): Promise<void> {
  const repo = process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO;
  if (!repo) {
    throw new Error("Thiếu GITHUB_REPOSITORY hoặc GH_REPO.");
  }

  const text = await readFile(file, "utf8");
  const content: unknown = JSON.parse(text);
  const manifest = parseDetectiveManifest(content);
  const release = await requireRenderedRelease({ repo, tag: manifest.release });
  const assets = pickDetectiveAssets(release.assets);

  await loadSecrets(true);

  const { seriesId, chapterId, videoId } = await importDetectiveVideo({ manifest, assets });

  await renameReleaseForPublishing({ repo, releaseId: release.id, videoId });
  console.log(`Đã nhập video #${videoId} (bộ #${seriesId}, chương #${chapterId}), đang chờ duyệt.`);
}

const [, entryFile = "", manifestFile = ""] = process.argv;
const entryPath = entryFile.replaceAll("\\", "/");
if (entryPath.endsWith("/detective-import.ts")) {
  importFromManifest(manifestFile).then(
    () => exitWhenUsageSettled(0),
    (error: unknown) => {
      console.error(error);
      void exitWhenUsageSettled(1);
    },
  );
}
