import { isRenderBlocked, needsWebMetadata } from "@/lib/web-text/candidate";
import { databaseWebTextStore } from "@/lib/web-text/store";

const EXIT_REACHED = 0;

const EXIT_EMPTY = 1;

const isEnabled = await databaseWebTextStore.isEnabled();
const candidates = await databaseWebTextStore.listCandidates();
const candidateIds = candidates.map((candidate) => candidate.videoId);
const records = await databaseWebTextStore.listRecords(candidateIds);
const recordPairs = records.map((record) => [record.videoId, record] as const);
const recordsByVideo = new Map(recordPairs);
const isWanted = (candidate: (typeof candidates)[number]) => {
  const record = recordsByVideo.get(candidate.videoId) ?? null;

  return needsWebMetadata({ candidate, record });
};
const wanted = candidates.filter(isWanted);
const wantedIds = wanted.map((candidate) => candidate.videoId);
const stories = wantedIds.length ? await databaseWebTextStore.loadStories(wantedIds) : new Map<number, string>();
const isRenderable = (candidate: (typeof candidates)[number]) => {
  const content = stories.get(candidate.videoId) ?? "";

  return !isRenderBlocked({ candidate, content });
};
const eligible = wanted.filter(isRenderable);
const reached = isEnabled ? eligible.length : 0;

console.log(`SWITCH=${isEnabled ? "on" : "off"} ELIGIBLE_IF_ON=${eligible.length}`);
console.log(`REACH_COUNT=${reached} TOTAL=${candidates.length} SOURCE=prod-ro`);
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
