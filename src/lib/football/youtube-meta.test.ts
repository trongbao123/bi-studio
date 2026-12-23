import { describe, expect, it } from "vitest";
import { tagCost } from "../youtube-tags";
import type { FootballBulletinPick, FootballBulletinSnapshot } from "./edition-bulletin";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballRegion } from "./enums/FootballRegion.enum";
import { ScriptSegmentKind } from "./enums/ScriptSegmentKind.enum";
import { SensitivityLevel } from "./enums/SensitivityLevel.enum";
import { TransferState } from "./enums/TransferState.enum";
import { footballTags, footballVideoMeta } from "./youtube-meta";

const pick = ({ id, ...patch }: Partial<FootballBulletinPick> & { id: string }): FootballBulletinPick => ({
  id, storyIds: [id], headline: `Arsenal và Man Utd tin ${id}`, outlets: ["BBC"], transfer: TransferState.NONE, sensitivity: SensitivityLevel.NORMAL,
  region: FootballRegion.ENGLAND, court: false, unconfirmed: false, links: [{ outlet: "BBC", url: `https://www.bbc.co.uk/sport/${id}` }], ...patch,
});

const bulletin = ({ picks, title = "Bản tin sáng 23/12" }: { picks: FootballBulletinPick[]; title?: string }): FootballBulletinSnapshot => {
  const segments = [
    { kind: ScriptSegmentKind.OPENING, storyIds: [], text: "Xin chào." },
    ...picks.map(({ id }) => ({ kind: ScriptSegmentKind.STORY, storyIds: [id], text: `Lời ${id}.` })),
    { kind: ScriptSegmentKind.CLOSING, storyIds: [], text: "Tạm biệt." },
  ];

  return { version: 1, date: "2026-12-23", edition: FootballEdition.MORNING, title, segments, picks, results: [], upcoming: [] };
};

const stories = [pick({ id: "a" }), pick({ id: "b", transfer: TransferState.RUMOUR }), pick({ id: "c", unconfirmed: true })];
const segmentStarts = [0, 30, 90, 150, 3700];

describe("footballVideoMeta", () => {
  const meta = footballVideoMeta({ bulletin: bulletin({ picks: stories }), segmentStarts, credits: "Nhạc nền: bài thử" });

  it("giữ tiêu đề đã soát, không có Short", () => {
    expect(meta).toMatchObject({ title: "Bản tin sáng 23/12", shortTitle: "", shortDescription: "" });
  });

  it("danh sách tin giữ nhãn tin đồn và chưa xác nhận", () => {
    expect(meta.description).toContain("• Arsenal và Man Utd tin a\n");
    expect(meta.description).toContain("• Arsenal và Man Utd tin b (tin đồn)");
    expect(meta.description).toContain("• Arsenal và Man Utd tin c (chưa xác nhận)");
  });

  it("mốc thời gian theo đầu mỗi đoạn, mốc đầu là 00:00, quá một giờ ghi cả giờ", () => {
    expect(meta.description).toContain("00:00 Mở đầu");
    expect(meta.description).toContain("00:30 Arsenal và Man Utd tin a");
    expect(meta.description).toContain("01:30 Arsenal và Man Utd tin b (tin đồn)");
    expect(meta.description).toContain("1:01:40 Lời kết");
  });

  it("số mốc không khớp số đoạn thì không bịa mốc", () => {
    const rough = footballVideoMeta({ bulletin: bulletin({ picks: stories }), segmentStarts: segmentStarts.slice(0, 2), credits: "" });

    expect(rough.description).not.toContain("00:00");
  });

  it("nguồn kèm link, ghi công nhạc, nhãn AI", () => {
    expect(meta.description).toContain("BBC: https://www.bbc.co.uk/sport/a");
    expect(meta.description).toContain("Nhạc nền: bài thử");
    expect(meta.description).toContain("AI");
  });

  it("trong trần của YouTube: tiêu đề 100 ký tự, mô tả 5000 byte, tag 500, không có dấu nhọn", () => {
    const many = Array.from({ length: 40 }, (_, index) => pick({ id: `p${index}`, headline: `Liverpool <ký> hợp đồng cầu thủ số ${index} với mức phí rất lớn` }));
    const long = footballVideoMeta({ bulletin: bulletin({ picks: many, title: `Chuyển nhượng ${"rất nóng ".repeat(30)}` }), segmentStarts: [], credits: "Nhạc nền: bài thử" });

    expect(long.title.length).toBeLessThanOrEqual(100);
    expect(long.title.endsWith(" ")).toBe(false);
    expect(Buffer.byteLength(long.description, "utf8")).toBeLessThanOrEqual(5000);
    expect(long.description).not.toMatch(/[<>]/);
    expect(long.description).toContain("Nhạc nền: bài thử");
    const cost = long.tags.reduce((total, tag) => total + tagCost(tag) + 1, 0);
    expect(cost).toBeLessThanOrEqual(501);
  });

  it("minor3 danh sách tin dài không lấy mất chỗ của nguồn và ghi công", () => {
    const headline = "Câu lạc bộ chuẩn bị chiêu mộ tiền đạo người Bồ Đào Nha trong tháng Một với mức phí kỷ lục của đội";
    const picks = Array.from({ length: 12 }, (_, index) => pick({
      id: `p${index}`, headline: `${headline} ${index}`,
      links: ["vnexpress.net", "www.bbc.co.uk"].map((host) => ({ outlet: host, url: `https://${host}/bong-da/bai-viet-rat-dai-ve-chuyen-nhuong-mua-dong-${index}.html` })),
    }));
    const starts = [0, ...picks.map((_, index) => 30 + index * 40), 600];
    const long = footballVideoMeta({ bulletin: bulletin({ picks }), segmentStarts: starts, credits: "Nhạc nền: bài thử" });

    expect(long.description.match(/^- .+: https:/gm)).toHaveLength(24);
    expect(long.description).toContain("Nhạc nền: bài thử");
    expect(Buffer.byteLength(long.description, "utf8")).toBeLessThanOrEqual(5000);
  });

  it("minor3 mốc kết quả không gán mọi trận cho Ngoại hạng Anh", () => {
    const base = bulletin({ picks: stories });
    const segments = [...base.segments.slice(0, -1), { kind: ScriptSegmentKind.RESULTS, storyIds: [], text: "Kết quả." }];
    const { description } = footballVideoMeta({ bulletin: { ...base, segments }, segmentStarts, credits: "" });

    expect(description).toContain("Kết quả trận đấu");
    expect(description).not.toContain("Kết quả Ngoại hạng Anh");
  });

  it("tag bóng đá, không lẫn tag truyện", () => {
    expect(meta.tags).toContain("bóng đá");
    expect(meta.tags).toContain("arsenal");
    expect(footballTags([...meta.tags, "Bóng Đá", "x".repeat(600)])).toEqual(meta.tags);
  });
});
