import { z } from "zod";
import { kaggleAuth, kernelState } from "@/../pipeline/kaggle";

const KERNEL_LIMIT = 10;
const FETCH_TIMEOUT_MS = 12_000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MS_PER_MINUTE = 60_000;
const RUNS_PAGE_SIZE = 100;

const kernelListSchema = z.array(z.object({ ref: z.string(), title: z.string().optional() }));
const actionRunsSchema = z.object({
  total_count: z.number().int().nonnegative(),
  workflow_runs: z.array(z.object({
    run_started_at: z.string().nullable(),
    updated_at: z.string(),
    run_duration_ms: z.number().nonnegative().optional(),
  })),
});

export async function recentKaggleKernels() {
  const auth = kaggleAuth();
  if (!auth) return null;

  const url = new URL("https://www.kaggle.com/api/v1/kernels/list");
  url.search = new URLSearchParams({ user: auth.username, sortBy: "dateRun", pageSize: String(KERNEL_LIMIT) }).toString();
  try {
    const kernelListReply = await fetch(url, {
      headers: { Authorization: `Bearer ${auth.token}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!kernelListReply.ok) return null;
    const kernels = kernelListSchema.parse(await kernelListReply.json()).slice(0, KERNEL_LIMIT);
    return await Promise.all(kernels.map(async ({ ref, title }) => {
      const slug = ref.split("/").at(-1);
      const status = slug ? await kernelState(auth, slug).catch(() => null) : null;
      return { ref, title: title ?? ref, phase: status?.phase ?? null };
    }));
  } catch {
    return null;
  }
}

export async function recentActionMinutes(): Promise<number | null> {
  const token = process.env.GH_TOKEN;
  const repository = process.env.GH_REPO ?? process.env.GITHUB_REPOSITORY;
  if (!token || !repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) return null;

  const url = new URL(`https://api.github.com/repos/${repository}/actions/runs`);
  const cutoff = Date.now() - WEEK_MS;
  url.search = new URLSearchParams({
    created: `>=${new Date(cutoff).toISOString()}`, status: "completed", per_page: String(RUNS_PAGE_SIZE),
  }).toString();

  let totalMs = 0;
  try {
    for (let page = 1; page <= 10; page += 1) {
      url.searchParams.set("page", String(page));
      const actionRunsReply = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!actionRunsReply.ok) return null;
      const { workflow_runs: runs, total_count } = actionRunsSchema.parse(await actionRunsReply.json());
      for (const run of runs) {
        if (run.run_duration_ms !== undefined) {
          totalMs += run.run_duration_ms;
          continue;
        }
        if (!run.run_started_at) continue;
        const start = Date.parse(run.run_started_at);
        const end = Date.parse(run.updated_at);
        if (Number.isFinite(start) && Number.isFinite(end)) totalMs += Math.max(0, end - start);
      }
      if (page * RUNS_PAGE_SIZE >= total_count || runs.length < RUNS_PAGE_SIZE) {
        return Math.round(totalMs / MS_PER_MINUTE);
      }
    }
  } catch {
    return null;
  }
  return null;
}
