import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type { Cast } from "./cast";
import { CoverRenderError } from "./cover-audit-policy";
import { DESK_FILE, TEXT_ENCODING } from "./detective.constant";
import type { EpisodeCopy, SectionMark } from "./episode-copy";
import { downloadFiles, episodeKey, episodeTag, listFiles, uploadFiles } from "./episode-files";
import { isSpeechClip, type VoicePlan } from "./script-plan";

const run = promisify(execFile);
const DRAWING_DIRECTORY = "ve2d";
const DRAWING_SCRIPT = "bia.js";
const COPY_NAME = "chu-ap-phich";
const THUMBNAIL_FILE = "thumbnail.jpg";
const TEMPORARY_PREFIX = "bia-";
const NAME_BYTES = 8;
const DRAWING_TIMEOUT_MS = 120_000;

/** Bản cất của một tập đủ để soát và vẽ lại bìa. */
export interface EpisodeFiles {
  /** Khoá nội dung của kịch bản. */
  key: string;
  /** Tiêu đề các đoạn. */
  headings: readonly string[];
  /** Mốc bắt đầu từng đoạn trong video. */
  marks: readonly SectionMark[];
  /** Lời đọc ghép từ dàn giọng. */
  narration: string;
  /** Dàn vai dùng để vẽ. */
  cast: Cast;
  /** Bộ chữ đã viết lần dựng. */
  copy: EpisodeCopy;
}

interface LoadRequest {
  videoId: number;
  script: string;
}

/** Chữ bìa mới cần vẽ. */
export interface DrawRequest {
  /** Video nhận bìa. */
  videoId: number;
  /** Bộ chữ bìa. */
  bia: EpisodeCopy["bia"];
}

interface StoredMarks {
  moc: ({ doan: number; a: number } | { dung: number; a: number })[];
}

type StoredPlan = VoicePlan & Pick<EpisodeFiles, "headings">;

const temporaryDirectory = (): Promise<string> => {
  const prefix = path.join(tmpdir(), TEMPORARY_PREFIX);

  return mkdtemp(prefix);
};

async function readJson<Value>(file: string): Promise<Value> {
  const text = await readFile(file, TEXT_ENCODING);

  return JSON.parse(text) as Value;
}

const sectionMarks = ({ moc }: StoredMarks): SectionMark[] =>
  moc.flatMap((mark) => ("doan" in mark ? [{ section: mark.doan, start: mark.a }] : []));

function narrationOf({ clips }: VoicePlan): string {
  const texts = clips.filter(isSpeechClip).map(({ text }) => text);

  return texts.join("\n");
}

/**
 * Tải bản cất của một tập từ release.
 * @param request - video và kịch bản của nó
 * @returns bản cất; `undefined` khi release thiếu một trong các tệp cần
 */
export async function loadEpisode({ videoId, script }: LoadRequest): Promise<EpisodeFiles | undefined> {
  const key = episodeKey(script);
  const tag = episodeTag(String(videoId));
  const archive = `du-lieu-${key}.tgz`;
  const planName = `${DESK_FILE.plan}-${key}.json`;
  const castName = `${DESK_FILE.cast}-${key}.json`;
  const copyName = `${COPY_NAME}-${key}.json`;
  const wanted = [archive, planName, castName, copyName];
  const stored = await listFiles(tag);
  const names = stored.map(({ name }) => name);
  const storedNames = new Set(names);
  if (!wanted.every((name) => storedNames.has(name))) {
    return undefined;
  }

  const directory = await temporaryDirectory();
  await downloadFiles({ tag, files: wanted, directory });
  await run("tar", ["-xzf", archive], { cwd: directory });
  const plan = await readJson<StoredPlan>(path.join(directory, planName));
  const cast = await readJson<Cast>(path.join(directory, castName));
  const copy = await readJson<EpisodeCopy>(path.join(directory, copyName));
  const episode = await readJson<StoredMarks>(path.join(directory, DESK_FILE.marks));
  const marks = sectionMarks(episode);
  const narration = narrationOf(plan);

  return { key, headings: plan.headings, marks, narration, cast, copy };
}

async function renderCover(bia: EpisodeCopy["bia"]): Promise<string> {
  try {
    const directory = await temporaryDirectory();
    const copyFilePath = path.join(directory, DESK_FILE.copy);
    await writeFile(copyFilePath, JSON.stringify({ bia }), TEXT_ENCODING);
    const drawing = { cwd: DRAWING_DIRECTORY, timeout: DRAWING_TIMEOUT_MS, killSignal: "SIGKILL" } as const;
    await run("node", [DRAWING_SCRIPT, copyFilePath], drawing);
    const suffix = randomBytes(NAME_BYTES).toString("hex");
    const target = path.join(directory, `detective-thumbnail-${suffix}.jpg`);
    await copyFile(path.join(DRAWING_DIRECTORY, THUMBNAIL_FILE), target);

    return target;
  } catch (error) {
    throw new CoverRenderError("Không vẽ được bìa.", { cause: error });
  }
}

/**
 * Vẽ bìa mới và tải lên release dưới tên riêng, không đè bìa đang dùng.
 * @param request - video và bộ chữ bìa
 * @returns tên và id asset vừa tải
 * @throws CoverRenderError khi bộ vẽ bìa không ra ảnh
 */
export async function drawCover({ videoId, bia }: DrawRequest): Promise<{ name: string; id: number }> {
  const file = await renderCover(bia);
  const tag = episodeTag(String(videoId));
  await uploadFiles({ tag, files: [file] });
  const name = path.basename(file);
  const stored = await listFiles(tag);
  const uploaded = stored.find((candidate) => candidate.name === name);
  if (!uploaded) {
    throw new Error("Release không có bìa vừa tải.");
  }

  return { name, id: uploaded.id };
}
