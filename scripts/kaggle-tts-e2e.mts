// Chạy thật 1 lượt TTS trên Kaggle (P1): 3 đoạn → tải về đúng chỗ cache → narrate() dùng được mà không cần VieNeu local.
// Chạy: pnpm exec tsx --env-file=<.env chỉ có KAGGLE_USERNAME/KAGGLE_API_TOKEN> scripts/kaggle-tts-e2e.mts [--cpu]
import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { duration, ffmpegLog } from "../pipeline/ffmpeg";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";
import { chunksOf, finishKaggleTts, startKaggleTts } from "../pipeline/tts-kaggle";

/** Mệnh đề thử lặp lại để dựng văn bản đủ dài cho 3 đoạn TTS. */
const CLAUSE = "đoạn thử nghiệm ngắn dùng để kiểm tra đường tải tiếng về máy";
const CLAUSES_PER_SENTENCE = 29;
const SENTENCES = 3;
const gpu = !process.argv.includes("--cpu");
const dir = path.resolve(".render/kaggle-tts-e2e");
const voice = "vieneu-Đức Trí";
const narrator = "Đức Trí";
// Mỗi câu ~2.100 ký tự (dài hơn nửa trần 4.000) nên packChunks không gộp được → đúng 3 đoạn; kernel tự chia khúc 220 ký tự như thật.
const text = Array.from({ length: SENTENCES }, (_, s) => `${Array.from({ length: CLAUSES_PER_SENTENCE }, (_, c) => `${CLAUSE} lần ${s * 100 + c}`).join(", ")}.`).join("\n");

await rm(dir, { recursive: true, force: true });
const quotaBefore = await fetchKaggleGpuQuota();
const request = { text, dir, voice, narrator, gpu };
console.log(`Văn bản ${text.length} ký tự → ${chunksOf(request).length} đoạn; quota đã dùng ${quotaBefore ? Math.round(quotaBefore.usedSeconds / 60) : "?"} phút`);

const started = Date.now();
const session = await startKaggleTts(request);
if (!session) throw new Error("không đẩy được kernel");
console.log(`Đã đẩy ${session.kernelUrl} sau ${((Date.now() - started) / 1000).toFixed(0)} giây`);
const outcome = await finishKaggleTts({ ...request, session });
const wallMinutes = (Date.now() - started) / 60_000;
console.log("Kết quả:", JSON.stringify(outcome), `· tổng ${wallMinutes.toFixed(1)} phút từ lúc đẩy`);

let totalAudio = 0;
for (const chunk of chunksOf(request)) {
  const seconds = await duration(chunk.file).catch(() => 0);
  totalAudio += seconds;
  const probe = await ffmpegLog(["-i", chunk.file, "-f", "null", "-"]).catch(() => "");
  const format = probe.match(/Audio: pcm_s16le[^\n]*/)?.[0] ?? "?";
  console.log(`  ${path.basename(chunk.file)}: ${seconds.toFixed(1)}s cho ${chunk.text.length} ký tự (${(seconds / chunk.text.length).toFixed(3)} s/ký tự) · ${format}`);
}
console.log(`Tổng âm thanh ${totalAudio.toFixed(1)}s; file trong thư mục: ${(await readdir(dir)).join(", ")}`);

const again = await startKaggleTts(request);
console.log(`Chạy lại: ${again === null ? "không đẩy kernel mới (đủ cache)" : "ĐẨY MỚI (sai)"}`);

const quotaAfter = await fetchKaggleGpuQuota();
if (quotaBefore && quotaAfter) console.log(`Quota GPU: +${((quotaAfter.usedSeconds - quotaBefore.usedSeconds) / 60).toFixed(1)} phút (${Math.round(quotaAfter.usedSeconds / 60)}/${Math.round(quotaAfter.totalSeconds / 60)})`);
