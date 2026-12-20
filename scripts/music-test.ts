import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MUSIC_PROMPTS } from "@/lib/music-library";
import { runMusicOnCpu } from "../pipeline/music-cpu";

/** Bài thử đủ ngắn để chạy nhanh nhưng vẫn đi hết đường cài pip, tải model và sinh thật. */
const TEST_SECONDS = 30;
/** Kênh và mood lấy từ thư viện thật để prompt đúng như daily dùng. */
const TEST_CHANNEL = "chuyen-doi";
/** Mood thử, một trong bốn mood của kênh chuyện đời. */
const TEST_MOOD = "calm";

/** Sinh đúng 1 bài bằng CPU như daily nhưng không đẩy Release/ghi thư viện; thoát 1 nếu không ra file WAV. */
async function main(): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), "mts-music-test-"));
  try {
    const job = { key: "test", channel: TEST_CHANNEL, mood: TEST_MOOD, prompt: MUSIC_PROMPTS[TEST_CHANNEL][TEST_MOOD], seconds: TEST_SECONDS };
    const wavs = await runMusicOnCpu({ dir, jobs: [job] });
    const file = wavs.get(job.key);
    if (!file) throw new Error("Không sinh được bài nhạc CPU nào — xem lỗi pip/model ở trên.");

    const { size } = await stat(file);
    console.log(`✅ Nhạc CPU sinh được ${path.basename(file)} (${size} byte)`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(reason);
  process.exit(1);
});
