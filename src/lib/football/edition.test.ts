import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITION_HEARTBEAT_MS, EDITION_LEASE_MS, FOOTBALL_COMEDY_ENABLED } from "./constants/edition.constant";
import { footballEditionAt, footballSlot } from "./edition";
import { footballHistory, parseFootballEdition, type FootballEditionEntry } from "./edition-record";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballEditionStatus } from "./enums/FootballEditionStatus.enum";
import { FootballSlotReason } from "./enums/FootballSlotReason.enum";
import { footballNewsWindow } from "./stories";

const vn = (text: string) => new Date(`${text}+07:00`);
const openAt = (text: string) => footballEditionAt({ now: vn(text) });
const slotNames = ({ slots }: ReturnType<typeof footballEditionAt>) => slots.map((slot) => `${slot.date}/${slot.edition}`);
const names = (text: string) => slotNames(openAt(text));
const comedyNames = (text: string) => slotNames(footballEditionAt({ now: vn(text), comedy: true }));

beforeEach(() => vi.stubEnv("TZ", "UTC"));
afterEach(() => vi.unstubAllEnvs());

describe("AC-1 AC-6 khung giờ theo giờ VN khi máy chạy UTC", () => {
  it.each([
    ["2026-12-23T07:59:59", [], FootballSlotReason.BEFORE_SLOT],
    ["2026-12-23T08:00:00", ["2026-12-23/sang"], null],
    ["2026-12-23T10:30:00", ["2026-12-23/sang"], null],
    ["2026-12-23T10:30:01", [], FootballSlotReason.TOO_LATE],
    ["2026-12-23T11:50:00", [], FootballSlotReason.TOO_LATE],
    ["2026-12-23T12:00:00", [], FootballSlotReason.SLOT_EXPIRED],
    ["2026-12-23T19:59:59", [], FootballSlotReason.SLOT_EXPIRED],
    ["2026-12-23T20:00:00", ["2026-12-23/toi"], null],
    ["2026-12-23T22:30:00", ["2026-12-23/toi"], null],
    ["2026-12-23T22:30:01", [], FootballSlotReason.TOO_LATE],
    ["2026-12-24T00:00:00", [], FootballSlotReason.BEFORE_SLOT],
    ["2026-12-24T00:30:00", [], FootballSlotReason.BEFORE_SLOT],
  ])("%s", (text, slots, reason) => {
    expect(names(text)).toEqual(slots);
    expect(openAt(text).reason).toBe(reason);
  });

  it("hạn: sáng 12:00, tối 24:00 cùng ngày, hài sau 72 giờ", () => {
    const date = "2026-12-22";
    expect(footballSlot({ date, edition: FootballEdition.MORNING }).expiresAt).toEqual(vn("2026-12-22T12:00:00"));
    expect(footballSlot({ date, edition: FootballEdition.EVENING }).expiresAt).toEqual(vn("2026-12-23T00:00:00"));
    expect(footballSlot({ date, edition: FootballEdition.COMEDY }).expiresAt).toEqual(vn("2026-12-25T20:00:00"));
  });

  it("mốc khung trùng mốc cuối cửa sổ tin", () => {
    for (const edition of Object.values(FootballEdition)) {
      const date = "2026-12-22";
      expect(footballSlot({ date, edition }).startsAt).toEqual(footballNewsWindow({ date, edition }).end);
    }
  });

  it("ngày sai dạng thì ném lỗi", () => {
    expect(() => footballSlot({ date: "22/12/2026", edition: FootballEdition.MORNING })).toThrow("YYYY-MM-DD");
  });

  it("hài tắt bằng hằng; bật thì có thứ Ba, thứ Sáu và còn mở trong 72 giờ", () => {
    expect(FOOTBALL_COMEDY_ENABLED).toBe(false);
    expect(names("2026-12-22T20:00:00")).toEqual(["2026-12-22/toi"]);
    expect(comedyNames("2026-12-22T20:00:00")).toEqual(["2026-12-22/toi", "2026-12-22/hai"]);
    expect(comedyNames("2026-12-23T09:00:00")).toEqual(["2026-12-23/sang", "2026-12-22/hai"]);
    expect(comedyNames("2026-12-25T18:30:00")).toEqual(["2026-12-22/hai"]);
    expect(comedyNames("2026-12-25T18:30:01")).toEqual([]);
    expect(comedyNames("2026-12-25T20:00:00")).toEqual(["2026-12-25/toi", "2026-12-25/hai"]);
    expect(comedyNames("2026-12-24T20:00:00")).toEqual(["2026-12-24/toi", "2026-12-22/hai"]);
  });

  it("lease dài hơn nhiều nhịp tim", () => {
    expect(EDITION_LEASE_MS / EDITION_HEARTBEAT_MS).toBeGreaterThanOrEqual(5);
  });
});

const record = {
  status: FootballEditionStatus.CLAIMED, token: "t", heartbeatAtMs: 1, attempts: 1, startsAtMs: 1, expiresAtMs: 2,
  chapterId: null, videoId: null, usedStories: [], resultIds: [], reason: null, notified: false,
};

describe("đọc bản ghi khung", () => {
  const key = "football_edition:7:2026-12-23:sang";

  it("bản ghi đúng dạng được đọc nguyên", () => {
    expect(parseFootballEdition({ key, value: record })).toEqual(record);
  });

  it.each([
    ["null", null],
    ["mảng", []],
    ["trạng thái lạ", { ...record, status: "xong" }],
    ["attempts là chuỗi", { ...record, attempts: "1" }],
    ["thiếu resultIds", { ...record, resultIds: undefined }],
    ["có chương mà không có video", { ...record, chapterId: 4 }],
    ["scripted mà không có chương", { ...record, status: FootballEditionStatus.SCRIPTED }],
  ])("hỏng (%s) thì ném lỗi nêu khoá", (_name, value) => {
    expect(() => parseFootballEdition({ key, value })).toThrow(key);
  });
});

interface EntrySpec {
  date: string;
  edition: FootballEdition;
  patch: Partial<FootballEditionEntry["record"]>;
}

function entry({ date, edition, patch }: EntrySpec): FootballEditionEntry {
  const slot = footballSlot({ date, edition });
  const scripted = { ...record, status: FootballEditionStatus.DONE, chapterId: 1, videoId: 1, startsAtMs: slot.startsAt.getTime() };

  return { date, edition, record: { ...scripted, ...patch } };
}

const story = (url: string) => ({ titles: [url], urls: [url], official: false, publishedAt: "2026-12-22T10:00:00.000Z" });

describe("AC-2 lịch sử cho khung sau", () => {
  const slot = footballSlot({ date: "2026-12-23", edition: FootballEdition.EVENING });

  it("bản sáng bị bỏ thì cửa sổ bản tối nối từ bản tối hôm trước", () => {
    const entries = [
      entry({ date: "2026-12-22", edition: FootballEdition.EVENING, patch: { usedStories: [story("a")], resultIds: [1, 2] } }),
      entry({ date: "2026-12-23", edition: FootballEdition.MORNING, patch: { status: FootballEditionStatus.SKIPPED, chapterId: null, videoId: null, usedStories: [story("b")], resultIds: [3] } }),
    ];
    const history = footballHistory({ entries, slot });
    expect(history).toEqual({ used: [story("a")], reportedResults: [1, 2], lastEditionAt: vn("2026-12-22T20:00:00") });
    const window = footballNewsWindow({ date: slot.date, edition: slot.edition, lastEditionAt: history.lastEditionAt });
    expect(window.start).toEqual(vn("2026-12-22T20:00:00"));
  });

  it("khung hết hạn, chưa tới kịch bản, chính khung này, quá cũ và khác loại không tính", () => {
    const used = { usedStories: [story("x")], resultIds: [9] };
    const entries = [
      entry({ date: "2026-12-22", edition: FootballEdition.MORNING, patch: { ...used, status: FootballEditionStatus.EXPIRED } }),
      entry({ date: "2026-12-22", edition: FootballEdition.EVENING, patch: { ...used, status: FootballEditionStatus.COLLECTED, chapterId: null, videoId: null } }),
      entry({ date: "2026-12-23", edition: FootballEdition.EVENING, patch: used }),
      entry({ date: "2026-12-10", edition: FootballEdition.EVENING, patch: used }),
      entry({ date: "2026-12-22", edition: FootballEdition.COMEDY, patch: used }),
    ];
    expect(footballHistory({ entries, slot })).toEqual({ used: [], reportedResults: undefined, lastEditionAt: undefined });
  });

  it("gộp id trận, không lặp, lấy mốc bản gần nhất", () => {
    const entries = [
      entry({ date: "2026-12-23", edition: FootballEdition.MORNING, patch: { status: FootballEditionStatus.QUEUED, resultIds: [2, 3] } }),
      entry({ date: "2026-12-22", edition: FootballEdition.EVENING, patch: { resultIds: [1, 2] } }),
    ];
    const history = footballHistory({ entries, slot });
    expect(history.reportedResults?.toSorted()).toEqual([1, 2, 3]);
    expect(history.lastEditionAt).toEqual(vn("2026-12-23T08:00:00"));
  });
});
