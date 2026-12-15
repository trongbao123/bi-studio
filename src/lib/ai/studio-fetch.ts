import { waitForStudioAi } from "@/lib/ai/studio-pause";

/** Metered SDK transport. The guard runs again for every SDK retry. */
export async function studioAiFetch(input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> {
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  await waitForStudioAi(signal);
  return fetch(input, init);
}
