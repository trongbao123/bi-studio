import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import { channelProfile } from "@/lib/channel-profile";
import { z } from "zod";
import { chapters, series, videos } from "@/db/schema";
import { canRun, providerFor } from "@/lib/ai";
import { antigravityBinary } from "@/lib/ai/cli";
import type { RoutedJsonRequest } from "@/lib/ai/types";
import type { Ai } from "@/lib/story/editor";
import { loadJobOverrides, resolveJobChain } from "@/lib/ai/job-routing";
import { renderTemplate } from "@/lib/prompts/render";
import { installPromptPack } from "@/lib/prompts/store";
import { lifeOpeningCheck, lifeWriterSystem } from "@/lib/story/life";
import { lifePromiseOf } from "@/lib/story/life-promise";
import { OpeningStyle } from "@/lib/story/enums/OpeningStyle.enum";
import { attachLifeTeaser, LIFE_TRAILER_TEMPERATURE, readAloudBodyOpening } from "@/lib/story/life-teaser-step";
import { lifeNarratorFirstPerson, lifeTeaserIssues, splitLifeTeaser } from "@/lib/story/life-teaser";
import { revisedPreviewOpening } from "./life-trailer-preview-opening";
import { privatePackPath, readPrivatePack } from "./prompts-private-file";
import { speakVieneu, stopVieneu } from "../pipeline/tts-vieneu";
import { closePreviewDatabase, db } from "./life-trailer-preview-db";

/** Fixed comparison source selected by the owner. */
const SOURCE_YOUTUBE_ID = "6jZvUjRpk6M";
/** Private preview artifacts stay outside the repository. */
const COMPARISON_DIRECTORY = "/tmp/lto-preview";
/** Work files are separate for each comparison round. */
const PREVIEW_DIRECTORY = path.join(COMPARISON_DIRECTORY, "v3a");
/** Requested temperature difference for the listening comparison. */
const COMPARISON_TEMPERATURE_INCREMENT = 0.2;
/** Maximum sampling temperature allowed by the owner. */
const COMPARISON_MAX_TEMPERATURE = 1.0;
/** Requested body opening size and source replacement range, in characters. */
const BODY_MIN_CHARACTERS = 1200;
/** Maximum rewritten body opening size. */
const BODY_MAX_CHARACTERS = 1400;
/** Earliest permitted source replacement boundary. */
const REPLACEMENT_MIN_CHARACTERS = 800;
/** Latest permitted source replacement boundary. */
const REPLACEMENT_MAX_CHARACTERS = 4300;
/** Actual spoken trailer duration accepted by the owner. */
const TRAILER_MIN_SECONDS = 40;
/** Upper bound of the requested trailer duration. */
const TRAILER_MAX_SECONDS = 60;
/** External processes receive argument arrays, preserving literal paths. */
const execute = promisify(execFile);
/** Nhiệt độ Writer yêu cầu khi viết thân chương trong story/service.ts. */
const BODY_WRITER_REQUEST_TEMPERATURE = 0.9;
/** Runtime AI job selected for both rewrite and preview trailer. */
const PREVIEW_AI_JOB = "writer" as const;
/** Provider required for the Antigravity listening comparison. */
const PREVIEW_WRITER_PROVIDER = "gemini-cli";
/** Render progress label recording the lifted dialogue. */
const LIFTED_DIALOGUE_LABEL = "Thoại mở đầu";
/** Local media encoder. */
const FFMPEG_BINARY = "ffmpeg";
/** Comparison recording duration. */
const PREVIEW_SECONDS = 120;
/** Encoded listening preview. */
const PREVIEW_MP3_FILE = "opening-new.mp3";
/** Preview evidence manifest. */
const EVIDENCE_FILE = "evidence.json";
/** Accepted trailer text. */
const TRAILER_TEXT_FILE = "trailer.txt";
/** Complete rewritten body text. */
const BODY_TEXT_FILE = "body-opening.txt";
/** Complete listener narration text. */
const NEW_TEXT_FILE = "opening-new.txt";
/** Final source cue before 120 seconds, aligned against the published Vietnamese subtitle track. */
const ORIGINAL_END_CUE = "Mẹ tôi hỏi trước, như thể bà đã chờ cả buổi chiều để";
/** End of the first evening; the next untouched paragraph starts the following morning. */
const REPLACEMENT_END_CUE = "Tôi cũng nghĩ đến chiếc xe đạp ngoài hiên, giờ đã bơm căng hai lốp.";

/** Write a private artifact without exposing content through command logs. */
async function saveArtifact(name: string, text: string): Promise<void> {
  const file = path.join(PREVIEW_DIRECTORY, name);
  await writeFile(file, text, { mode: 0o600 });
}

/** Superseded audio and evidence cannot survive publication of new narration text. */
async function clearPreviousNarration(): Promise<void> {
  const generatedFiles = [PREVIEW_MP3_FILE, "opening-new.wav", "opening-new-full.wav", "body-full.wav", "trailer.wav", EVIDENCE_FILE];
  for (const fileName of generatedFiles) {
    const file = path.join(PREVIEW_DIRECTORY, fileName);
    await rm(file, { force: true });
  }
}

/** Measure encoded output, including encoder delay. */
async function audioSeconds(file: string): Promise<number> {
  const probe = await execute("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  const seconds = Number(probe.stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(`ffprobe chưa đo được thời lượng: ${file}`);
  }

  return seconds;
}

/** Concatenate speech segments without re-synthesizing any words. */
async function concatenateSpeech(files: readonly string[], outputFile: string): Promise<void> {
  const inputArguments = files.flatMap((file) => ["-i", file]);
  const inputStreams = files.map((_file, index) => "[" + index + ":a]").join("");
  const concatenateFilter = inputStreams + "concat=n=" + files.length + ":v=0:a=1[out]";

  await execute(FFMPEG_BINARY, ["-v", "error", "-y", ...inputArguments, "-filter_complex", concatenateFilter, "-map", "[out]", outputFile]);
}

/** Keep the trailer fixed and finish the comparison at the closest complete sentence to two minutes. */
type PreviewSpeechInput = {
  /** Only the trailer format has a 40–60 second duration target. */
  openingStyle: OpeningStyle;
  /** Validated runtime trailer. */
  trailer: string;
  /** Runtime radio transition. */
  bridge: string;
  /** Complete rewritten opening. */
  bodyOpening: string;
  /** Original render narrator. */
  voice: string;
};

/** Measured durations of the generated speech artifacts. */
type PreviewSpeechDurations = {
  /** Identical trailer included in the comparison. */
  trailerSeconds: number;
  /** Comparison ending at a sentence boundary. */
  newSeconds: number;
  /** Complete trailer, transition and rewritten body. */
  fullNewSeconds: number;
  /** Final complete body sentence included in the listener comparison. */
  previewLastSentence: string;
  /** Exact speech segments included in the published MP3. */
  spokenPreview: string;
};

/** Current speech content and narrator used to identify cached PCM. */
type SpeechIdentity = {
  /** Exact text sent to VieNeu. */
  text: string;
  /** Narrator from original render evidence. */
  voice: string;
};

/** Cumulative speech position after a complete sentence. */
type SentenceEndpoint = {
  /** Total time including the fixed trailer. */
  seconds: number;
  /** Number of complete body sentences included. */
  count: number;
};

/** Hash the exact text used by the speech worker. */
function textHash(text: string): string {
  const hash = createHash("sha256").update(text).digest("hex");

  return hash;
}

/** Speech cache identity includes the exact current text and narrator. */
function speechFile(speech: SpeechIdentity): string {
  const identity = speech.voice + "\0" + speech.text;
  const hash = textHash(identity);
  const fileName = "speech-" + hash + ".wav";
  const file = path.join(PREVIEW_DIRECTORY, fileName);

  return file;
}

/** Keep the trailer fixed and finish the comparison at the closest complete sentence to two minutes. */
async function renderPreviewSpeech(text: PreviewSpeechInput): Promise<PreviewSpeechDurations> {
  process.env.VIENEU_PYTHON ??= path.join(COMPARISON_DIRECTORY, "venv/bin/python");
  const trailerFile = speechFile({ text: text.trailer, voice: text.voice });
  await speakVieneu(text.trailer, trailerFile, text.voice);
  const publicTrailer = path.join(PREVIEW_DIRECTORY, "trailer.wav");
  await copyFile(trailerFile, publicTrailer);
  const trailerSeconds = await audioSeconds(trailerFile);
  const isOutsideTrailerDuration = trailerSeconds < TRAILER_MIN_SECONDS || trailerSeconds > TRAILER_MAX_SECONDS;
  if (text.openingStyle === OpeningStyle.TRAILER && isOutsideTrailerDuration) {
    throw new Error(`Measured trailer is ${trailerSeconds}s, outside 40–60s`);
  }

  const bodyText = [text.bridge, text.bodyOpening].filter(Boolean).join("\n\n");
  const sentences = bodyText.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const sentenceFiles: string[] = [];
  let elapsedSeconds = trailerSeconds;
  const endpoints: SentenceEndpoint[] = [];
  for (const sentence of sentences) {
    const file = speechFile({ text: sentence, voice: text.voice });
    await speakVieneu(sentence, file, text.voice);
    const seconds = await audioSeconds(file);
    elapsedSeconds += seconds;
    sentenceFiles.push(file);
    endpoints.push({ seconds: elapsedSeconds, count: sentenceFiles.length });
  }
  const chooseCloserEndpoint = (best: SentenceEndpoint, candidate: SentenceEndpoint) => {
    const candidateDistance = Math.abs(candidate.seconds - PREVIEW_SECONDS);
    const bestDistance = Math.abs(best.seconds - PREVIEW_SECONDS);
    if (candidateDistance < bestDistance) {
      return candidate;
    }

    return best;
  };
  const closest = endpoints.reduce(chooseCloserEndpoint);
  const fullBody = path.join(PREVIEW_DIRECTORY, "body-full.wav");
  await concatenateSpeech(sentenceFiles, fullBody);
  const fullNew = path.join(PREVIEW_DIRECTORY, "opening-new-full.wav");
  await concatenateSpeech([trailerFile, fullBody], fullNew);
  const previewSentences = sentenceFiles.slice(0, closest.count);
  const previewWav = path.join(PREVIEW_DIRECTORY, "opening-new.wav");
  await concatenateSpeech([trailerFile, ...previewSentences], previewWav);
  const previewMp3 = path.join(PREVIEW_DIRECTORY, PREVIEW_MP3_FILE);
  await execute(FFMPEG_BINARY, ["-v", "error", "-y", "-i", previewWav, "-c:a", "libmp3lame", "-q:a", "2", previewMp3]);
  const newSeconds = await audioSeconds(previewMp3);
  const fullNewSeconds = await audioSeconds(fullNew);

  const previewLastSentence = sentences[closest.count - 1];

  const spokenPreview = [text.trailer, ...sentences.slice(0, closest.count)].join("\n\n");

  return { trailerSeconds, newSeconds, fullNewSeconds, previewLastSentence, spokenPreview };
}

/** Read chapter and narrator evidence from the selected published video. */
async function loadPublishedOpening() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required exactly; DB_URL fallback is disabled");

  const [source] = await db().select({
    id: videos.id, title: chapters.title, outline: chapters.outline, content: chapters.content,
    seriesTitle: series.title, channel: series.channel, progress: videos.progress, style: series.style, targetWords: series.targetWords,
  }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(videos.youtubeVideoId, SOURCE_YOUTUBE_ID));
  if (!source) throw new Error("Source video does not exist");

  const voiceEvidence = source.progress.steps.tts?.model;
  if (!voiceEvidence?.startsWith("VieNeu · ")) throw new Error("Original render voice evidence is unavailable");

  const voice = voiceEvidence.slice("VieNeu · ".length);
  const originalOpeningNote = source.progress.steps.tts?.log?.find((line) => line.text.startsWith(LIFTED_DIALOGUE_LABEL))?.text;
  const liftedOpening = originalOpeningNote?.split(": ").slice(1).join(": ");
  if (!liftedOpening) throw new Error("Original lifted dialogue evidence is unavailable");

  const originalCueStart = source.content.indexOf(ORIGINAL_END_CUE);
  if (originalCueStart < 0) throw new Error("Published subtitle boundary no longer matches the original chapter");

  const originalEnd = originalCueStart + ORIGINAL_END_CUE.length;
  const oldText = liftedOpening + "\n\n" + source.content.slice(0, originalEnd) + "\n";
  await saveArtifact("opening-old.txt", oldText);

  return { source, voice, voiceEvidence, originalOpeningNote };
}

/** Ghi nhận từng lượt trailer trên chính route đầu của chuỗi Writer. */
async function loadPreviewWriter() {
  const writerChain = resolveJobChain(PREVIEW_AI_JOB, await loadJobOverrides(true));
  const [primary] = writerChain.routes;
  const hasPrimaryWriter = primary?.provider === PREVIEW_WRITER_PROVIDER && antigravityBinary() && canRun(primary.provider);
  if (!hasPrimaryWriter) {
    throw new Error("Cần đăng nhập Antigravity và chọn đúng route Writer chính để dựng bản nghe.");
  }

  const ai = providerFor(primary);
  const trailerCalls: Array<{ job: string; model?: string; requestedTemperature?: number }> = [];
  const trailerAi: Ai = {
    generateText: ai.generateText.bind(ai),
    generateJson: async <T,>(trailerRequest: RoutedJsonRequest<T>) => {
      if (trailerRequest.job !== PREVIEW_AI_JOB) {
        throw new Error("Trailer và lượt đọc thành tiếng phải dùng job Writer.");
      }

      const generated = await ai.generateJson(trailerRequest);

      const responseFile = "writer-response-" + (trailerCalls.length + 1) + ".json";
      await saveArtifact(responseFile, JSON.stringify(generated, null, 2));
      trailerCalls.push({ job: trailerRequest.job, model: ai.lastModel, requestedTemperature: trailerRequest.temperature });

      return generated;
    },
  };

  return { ai, trailerAi, trailerCalls, writerChain };
}

/** Dựng lời mới từ chương thật rồi xuất đúng đoạn đã đo bằng giọng đọc cũ. */
async function main(): Promise<void> {
  installPromptPack(readPrivatePack());
  const previewPackPath = path.join(path.dirname(privatePackPath()), "preview.json");
  const template = readPrivatePack(previewPackPath)["life.preview_body_opening"];
  if (!template || !("t" in template)) {
    throw new Error("Thiếu template Writer trong pack preview.");
  }

  const { source, voice, voiceEvidence, originalOpeningNote } = await loadPublishedOpening();
  const { ai, trailerAi, trailerCalls, writerChain } = await loadPreviewWriter();
  const openingSchema = z.object({ bodyOpening: z.string().min(BODY_MIN_CHARACTERS).max(BODY_MAX_CHARACTERS), replacementEndQuote: z.literal(REPLACEMENT_END_CUE) });
  const rules = lifeOpeningCheck().rules.join("\n");
  const request = {
    system: lifeWriterSystem(source),
    prompt: renderTemplate(template.t, {
      rules,
      cue: REPLACEMENT_END_CUE,
      title: source.title,
      outline: source.outline,
      content: source.content,
    }),
    schema: openingSchema,
    job: PREVIEW_AI_JOB,
    tier: "quality" as const,
    temperature: BODY_WRITER_REQUEST_TEMPERATURE,
  };
  const opening = await ai.generateJson(request);
  const writerModel = ai.lastModel;

  await saveArtifact("body-rewrite.json", JSON.stringify(opening, null, 2));
  const boundaryIndex = source.content.indexOf(opening.replacementEndQuote);
  if (boundaryIndex < 0) throw new Error("Writer replacement boundary is absent from source");

  const replacementEnd = boundaryIndex + opening.replacementEndQuote.length;
  if (replacementEnd < REPLACEMENT_MIN_CHARACTERS || replacementEnd > REPLACEMENT_MAX_CHARACTERS) throw new Error("Writer replacement boundary is outside the requested opening");

  const nextScene = source.content.slice(replacementEnd).trim();
  const body = opening.bodyOpening + "\n\n" + nextScene;
  const promise = lifePromiseOf({ title: source.title, outline: source.outline });
  const channelName = channelProfile(source.channel).youtubeTitle ?? source.seriesTitle;
  const attached = await attachLifeTeaser({ content: body, promise, channelName, requiredOpeningStyle: OpeningStyle.TRAILER, narratorFirstPerson: lifeNarratorFirstPerson(source.outline), ai: trailerAi });
  if (attached.warning) throw new Error(attached.warning);

  const { teaser, bridge, body: revisedBody } = splitLifeTeaser(attached.content);
  const { openingStyle } = attached;
  const missingOpening = !teaser || bridge === null || !openingStyle;
  if (missingOpening) {
    throw new Error("Writer output is missing the accepted opening or its style");
  }

  const revisedBoundary = readAloudBodyOpening(body).length;
  const suffixStart = Math.max(revisedBoundary, body.length - nextScene.length);
  const sourceSuffix = body.slice(suffixStart);
  const bodyOpening = revisedPreviewOpening({ revisedBody, sourceSuffix });
  const higherRequest = Math.min(COMPARISON_MAX_TEMPERATURE, LIFE_TRAILER_TEMPERATURE + COMPARISON_TEMPERATURE_INCREMENT);
  const samplingComparison = {
    requestedBodyWriter: request.temperature,
    requestedBaseline: LIFE_TRAILER_TEMPERATURE,
    requestedHigher: Number(higherRequest.toFixed(2)),
    sentToAntigravity: null,
    effectiveTemperature: null,
    higherVariant: "Unavailable. Antigravity CLI does not expose sampling temperature.",
  };

  await clearPreviousNarration();
  await saveArtifact(BODY_TEXT_FILE, bodyOpening + "\n");
  await saveArtifact(TRAILER_TEXT_FILE, teaser + "\n");
  const spoken = await renderPreviewSpeech({ openingStyle, trailer: teaser, bridge, bodyOpening, voice });
  const { trailerSeconds, newSeconds, fullNewSeconds, previewLastSentence } = spoken;

  await saveArtifact(NEW_TEXT_FILE, spoken.spokenPreview + "\n");
  const speechTextSha256 = textHash(spoken.spokenPreview);
  const issues = lifeTeaserIssues({ content: attached.content, sourceBody: body, openingStyle, promise, channelName });
  const report = {
    videoId: source.id, youtubeId: SOURCE_YOUTUBE_ID, writerChain, writerModel, trailerCalls, samplingComparison,
    openingStyle, channelName, voice, voiceEvidence, bodyCharacters: bodyOpening.length, trailerCharacters: teaser.length,
    newSeconds, fullNewSeconds, trailerSeconds, previewLastSentence, speechTextSha256, issues,
    database: "DATABASE_URL only; PostgreSQL default_transaction_read_only=on; Drizzle mutation builders blocked; usage/limits/persistence removed from isolated bundle",
    audioNote: "MP3 ends at the nearest complete sentence to 120 seconds; TXT contains the same speech segments as the MP3. opening-new-full.wav preserves all narration.",
    originalOpeningNote,
  };
  await saveArtifact(EVIDENCE_FILE, JSON.stringify(report, null, 2));
  await copyFile(path.join(PREVIEW_DIRECTORY, NEW_TEXT_FILE), path.join(COMPARISON_DIRECTORY, "opening-new-v3a.txt"));
  await copyFile(path.join(PREVIEW_DIRECTORY, PREVIEW_MP3_FILE), path.join(COMPARISON_DIRECTORY, "opening-new-v3a.mp3"));
  console.log(JSON.stringify(report));
}

try {
  await main();
} finally {
  stopVieneu();
  await closePreviewDatabase();
}
