import { restoreCache } from "@actions/cache";
import { appendFile } from "node:fs/promises";

const key = process.env.MUSIC_CPU_CACHE_KEY;
if (key && await restoreCache(["~/.cache/mts-music-cpu"], key)) {
  await appendFile(process.env.GITHUB_ENV, "MUSIC_CPU_CACHE_HIT=true\n");
}
