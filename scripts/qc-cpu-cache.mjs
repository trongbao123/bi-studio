// Match the path string used by actions/cache/save (it participates in the cache version).
import { restoreCache } from "@actions/cache";
import { appendFile } from "node:fs/promises";

const key = process.env.QC_CPU_CACHE_KEY;
if (key && await restoreCache(["~/.cache/mts-qc-cpu"], key)) {
  await appendFile(process.env.GITHUB_ENV, "QC_CPU_CACHE_HIT=true\n");
}
