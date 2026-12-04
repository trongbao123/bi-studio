import { expect, it } from "vitest";
import type { VideoMeta } from "@/db/schema";
import { companionUploads } from "./companion-schedule";

it("keeps later YouTube slots when an earlier Short failed QC and deduplicates the legacy ID", () => {
  const clips = ["abc", undefined, "def"].map((youtubeId) => ({ youtubeId }));
  const meta = { companionShort: { clips } } as VideoMeta;
  expect(companionUploads(meta, "abc")).toEqual([{ id: "abc", index: 0 }, { id: "def", index: 2 }]);
  expect(companionUploads(null, "old")).toEqual([{ id: "old", index: 0 }]);
});
