import { describe, expect, it } from "vitest";
import type { FootballBulletinSnapshot } from "@/lib/football/edition-bulletin";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { sceneInput } from "./football-auto-render";

const confirmed = [
  { home: "Hoàng Anh Gia Lai", away: "Hà Tĩnh", homeScore: 1, awayScore: 0, kickoff: new Date("2026-12-22T05:00:00Z"), league: "V-League", sources: ["VnExpress", "Dân trí"] },
];

const bulletin = {
  version: 1, date: "2026-12-23", edition: FootballEdition.MORNING, title: "Bản tin", segments: [], picks: [], results: [], upcoming: [], confirmed,
} as unknown as FootballBulletinSnapshot;

describe("dựng từ bản tin đã lưu", () => {
  it("tỉ số giải ngoài FPL đã xác nhận đi vào bước dựng hình", () => {
    expect(sceneInput(bulletin).confirmedResults).toEqual(confirmed);
  });
});
