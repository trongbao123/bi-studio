import type { FootballPick, RejectedPick } from "./editorial";
import type { FootballRegion } from "./enums/FootballRegion.enum";
import { detectFootballTeams } from "./teams";

function clubOf({ headline, stories }: FootballPick): string {
  const titles = [headline, ...stories.map((story) => story.title)];
  const [club = ""] = detectFootballTeams(titles.join(" . "));

  return club;
}

function groupedBy<Item>({ items, keyOf }: { items: Item[]; keyOf: (item: Item) => string }): Item[] {
  const groups = new Map<string, Item[]>();
  for (const [index, item] of items.entries()) {
    const key = keyOf(item) || String(index);
    const group = groups.get(key) ?? [];
    groups.set(key, [...group, item]);
  }

  return [...groups.values()].flat();
}

function singleCourt(picks: FootballPick[]): { kept: FootballPick[]; dropped: RejectedPick[] } {
  const [first, ...extra] = picks.filter((pick) => pick.court);
  const kept = picks.filter((pick) => !pick.court || pick === first);
  const dropped = extra.map((pick) => ({ storyIds: pick.storyIds, reason: "mỗi bản chỉ một tin toà án" }));

  return { kept, dropped };
}

/** Thứ tự phát: không mở bằng tin toà án, tối đa một tin toà án, cùng mảng rồi cùng CLB đứng liền. */
export function arrangePicks(picks: FootballPick[]): { picks: FootballPick[]; rejected: RejectedPick[] } {
  const { kept, dropped } = singleCourt(picks);
  const lead = kept.find((pick) => !pick.court);
  const ordered = lead ? [lead, ...kept.filter((pick) => pick !== lead)] : kept;
  const regionOf = (pick: FootballPick): FootballRegion => pick.region;
  const regions = groupedBy({ items: ordered, keyOf: regionOf });
  const clubbed = regions.map((pick) => ({ pick, key: `${pick.region}:${clubOf(pick)}` }));
  const keyOf = ({ pick, key }: (typeof clubbed)[number]) => (key.endsWith(":") ? pick.id : key);
  const arranged = groupedBy({ items: clubbed, keyOf }).map(({ pick }) => pick);

  return { picks: arranged, rejected: dropped };
}
