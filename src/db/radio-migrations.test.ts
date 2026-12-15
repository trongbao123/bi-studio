import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";

it("AC-3 preserves the snapshot chain through radio clip usage and later migrations", () => {
  expect(journal.entries.some(entry => entry.tag === "0022_radio_clip_usage")).toBe(true);
  let previous = "00000000-0000-0000-0000-000000000000";
  for (const entry of journal.entries) {
    const prefix = entry.tag.split("_")[0];
    const snapshot = JSON.parse(readFileSync(`drizzle/meta/${prefix}_snapshot.json`, "utf8"));
    expect(snapshot.prevId).toBe(previous);
    previous = snapshot.id;
  }
});
