import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { readOrGeneratePreviewAnswer } from "./life-elder-preview-cache";
import { eq, getTableColumns, sql } from "drizzle-orm";
import { chapters, series, videos } from "@/db/schema";
import { canRun, providerFor, QuotaExhaustedError } from "@/lib/ai";
import { loadJobOverrides, resolveJobChain } from "@/lib/ai/job-routing";
import type { RoutedTextProvider, RoutedTextRequest, TextProvider } from "@/lib/ai/types";
import { installPromptPack } from "@/lib/prompts/store";
import { LIFE_ELDER_AI_JOBS, LIFE_ELDER_PREVIEW_WORDS } from "@/lib/story/constants/life-elder.constant";
import { ELDER_NARRATION_TEMPO } from "@/lib/story/constants/visual-format.constant";
import { bodyWithoutLeadTeaser, stripLifeMarkers } from "@/lib/story/life-teaser";
import { ELDER_NARRATORS } from "@/lib/tts/vieneu-voices";
import { listLifeElderRewriteQueue } from "../pipeline/life-elder-rewrite-store";
import { ffmpeg } from "../pipeline/ffmpeg";
import { sentences } from "../pipeline/text";
import { speakVieneu } from "../pipeline/tts-vieneu";
import { closePreviewDatabase, db } from "./life-meta-preview-db";
import { loadSecrets } from "./life-meta-preview-secrets";
import { readPrivateLifeMetaPlaybook, readPrivatePack } from "./prompts-private-file";

/** Only the local preview process reads packs from the operator's machine. */
const OUTPUT = path.resolve(process.env.LIFE_ELDER_PREVIEW_DIR ?? "/tmp/lea-preview");
/** Target duration in seconds for the owner's listening sample. */
const SAMPLE_SECONDS = 120;
/** Length of the owner review excerpt, including the spoken introduction. */
const OPENING_EXCERPT_CHARS = 2500;
/** Text actually spoken by the TTS sample. */
const SAMPLE_TRANSCRIPT = "opening.txt";

/** Direct providers omit the production router's per-job database writes. */
async function previewProvider(): Promise<RoutedTextProvider> {
  await loadSecrets();
  const overrides = await loadJobOverrides(true);
  const writer = resolveJobChain(LIFE_ELDER_AI_JOBS.writer, overrides);
  async function run<T>(request: RoutedTextRequest, schema: z.ZodType<T>, generate: (provider: TextProvider) => Promise<T>): Promise<T> {
    const chain = resolveJobChain(request.job, overrides);
    const attempted = new Set<string>();
    let failure: unknown;
    for (const route of [...chain.routes, ...writer.routes]) {
      const identity = `${route.provider} ${route.model ?? ""}`;
      if (attempted.has(identity) || !canRun(route.provider)) {
        continue;
      }

      attempted.add(identity);
      console.log(`Preview ${request.job}: ${identity}`);
      try {
        const directory = path.join(OUTPUT, "answers");
        const selected = providerFor(route);
        const generated = request.job === "opening-grader" ? await generate(selected) : await readOrGeneratePreviewAnswer({ directory, route: identity, request, schema, generate: () => generate(selected) });

        await recordOutlineEvidence(request.job, generated);

        return generated;
      } catch (error) {
        failure = error;
      }
    }
    if (failure instanceof QuotaExhaustedError) {
      throw new QuotaExhaustedError(`AI local hết lượt cho việc ${request.job}.`);
    }

    throw new Error(`Không hoàn tất được yêu cầu AI local cho việc ${request.job}.`);
  }
  const routed: RoutedTextProvider = {
    name: "preview",
    generateText: request => run(request, z.string(), provider => provider.generateText(request)),
    generateJson: request => run(request, request.schema, provider => provider.generateJson(request)),
  };

  return routed;
}

/** Keep the actual plan and Doctor feedback if a local sample stops before synthesis. */
async function recordOutlineEvidence(job: RoutedTextRequest["job"], generated: unknown): Promise<void> {
  const filenames: Record<string, string> = { outline: "plan.json", writer: "draft.json", "opening-grader": "opening-grade.json", "story-architect": "story-bible.json", "outline-doctor": "outline-grade.json" };
  const filename = filenames[job];
  if (!filename) {
    return;
  }

  const json = JSON.stringify(generated, null, 2);
  await writeFile(path.join(OUTPUT, filename), json, { mode: 0o600 });
}

/** Read columns available before migration, including the original script under review. */
async function previewSource(id: number) {
  const columns = getTableColumns(chapters);
  const [row] = await db().select({ chapter: { ...columns, elderProfile: sql<null>`null` }, series })
    .from(chapters).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, id));
  if (!row) {
    throw new Error(`Chương ${id} đã rời hàng chờ.`);
  }

  const siblings = await db().select({ youtubeVideoId: videos.youtubeVideoId }).from(videos).where(eq(videos.chapterId, id));

  return { ...row, videos: siblings };
}

/** Render with the same voice and rate as production, keeping intermediates outside Git. */
async function previewSpeech(text: string, gender: keyof typeof ELDER_NARRATORS) {
  const work = await mkdtemp(path.join(OUTPUT, "tts-"));
  try {
    const lines = sentences(text);
    const spoken: string[] = [];
    const files: string[] = [];
    let seconds = 0;
    for (const [index, line] of lines.entries()) {
      const name = `part-${index}.wav`;
      const file = path.join(work, name);
      await speakVieneu(line, file, ELDER_NARRATORS[gender]);
      spoken.push(line);
      files.push(`file '${name}'`);
      const probe = await promisify(execFile)("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
      seconds += Number(probe.stdout.trim()) / ELDER_NARRATION_TEMPO;
      if (seconds >= SAMPLE_SECONDS) {
        break;
      }
    }
    const list = path.join(work, "parts.txt");
    await writeFile(list, files.join("\n"));
    const outputFile = path.join(OUTPUT, "opening.mp3");
    const duration = String(SAMPLE_SECONDS);

    await writeFile(path.join(OUTPUT, SAMPLE_TRANSCRIPT), spoken.join("\n"), { mode: 0o600 });
    await ffmpeg(["-f", "concat", "-safe", "1", "-i", list, "-af", `atempo=${ELDER_NARRATION_TEMPO}`, "-t", duration, "-c:a", "libmp3lame", outputFile]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** --dry-run reads the queue only. Preview uses its first eligible chapter. */
async function main() {
  const queue = await listLifeElderRewriteQueue();
  if (process.argv.includes("--dry-run")) {
    const report = process.env.GITHUB_ACTIONS ? queue.map(({ chapterId, videoId, topicGroup }) => ({ chapterId, videoId, topicGroup })) : queue;
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  const chapterOption = process.argv.find(arg => arg.startsWith("--chapter="));
  const chapterId = Number(chapterOption?.slice("--chapter=".length));
  const first = chapterOption ? queue.find(item => item.chapterId === chapterId) : queue[0];
  if (!first) {
    throw new Error("Hàng chờ viết lại trống.");
  }

  await mkdir(OUTPUT, { recursive: true, mode: 0o700 });
  const source = await previewSource(first.chapterId);

  installPromptPack(readPrivatePack());
  const ai = await previewProvider();
  const playbook = readPrivateLifeMetaPlaybook();
  const { generateLifeElderCandidate } = await import("@/lib/story/life-elder-candidate");
  const full = process.argv.includes("--full");
  const candidate = await generateLifeElderCandidate({ ...source, preview: !full, ai, playbook,
    onProgress: ({ stage, lastDoctorScore }) => console.log("Candidate", stage, lastDoctorScore ?? ""),
  });
  if (full) {
    const body = stripLifeMarkers(bodyWithoutLeadTeaser(candidate.content));
    const opening = Array.from(body).slice(0, 1300).join("");
    const metadata = { title: candidate.title, description: candidate.description, ...candidate.thumbnailCaptions, elderOpeningWarning: candidate.elderOpeningWarning ?? null };

    await writeFile(path.join(OUTPUT, "opening-elder.txt"), opening, { mode: 0o600 });
    await writeFile(path.join(OUTPUT, "meta-elder.json"), JSON.stringify(metadata, null, 2), { mode: 0o600 });
    console.log("Candidate chờ duyệt (preview)", first.chapterId, candidate.words, candidate.outlineDoctor);
    return;
  }

  const text = stripLifeMarkers(candidate.content);
  const metadata = { videoId: first.videoId, chapterId: first.chapterId, title: candidate.title, description: candidate.description, profile: candidate.profile, openingStyle: candidate.openingStyle, openingGate: candidate.openingGate, outlineDoctor: candidate.outlineDoctor };

  await writeFile(path.join(OUTPUT, "outline.md"), candidate.outline, { mode: 0o600 });
  const excerpt = text.split(/\s+/u).slice(0, LIFE_ELDER_PREVIEW_WORDS).join(" ");
  await writeFile(path.join(OUTPUT, SAMPLE_TRANSCRIPT), excerpt, { mode: 0o600 });
  await writeFile(path.join(OUTPUT, "metadata.json"), JSON.stringify(metadata, null, 2), { mode: 0o600 });
  await writeFile(path.join(OUTPUT, "opening-elder.txt"), text.slice(0, OPENING_EXCERPT_CHARS), { mode: 0o600 });
  await previewSpeech(text, candidate.profile.gender);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(message);
  process.exitCode = 1;
}).finally(closePreviewDatabase);
