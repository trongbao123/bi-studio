import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITION_HEARTBEAT_MS, EDITION_LEASE_MS, EDITION_RENDER_MS, EDITION_WRITE_MS, FOOTBALL_COMEDY_ENABLED } from "./constants/edition.constant";
import { footballEditionAt, footballSlot, latestFootballStart } from "./edition";
import { footballHistory, parseFootballEdition, type FootballEditionEntry, type FootballVideoState } from "./edition-record";
import { footballNoticeSlots, footballSlotNotice } from "./edition-notice";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballEditionStatus } from "./enums/FootballEditionStatus.enum";
import { FootballSlotReason } from "./enums/FootballSlotReason.enum";
import { footballNewsWindow } from "./stories";

const vn = (text: string) => new Date(`${text}+07:00`);
const openAt = (text: string) => footballEditionAt({ now: vn(text) });
const slotNames = (slots: ReturnType<typeof footballEditionAt>["slots"]) => slots.map((slot) => `${slot.date}/${slot.edition}`);
const names = (text: string) => slotNames(openAt(text).slots);
const resumable = (text: string) => slotNames(openAt(text).resumable);
const comedyNames = (text: string) => slotNames(footballEditionAt({ now: vn(text), comedy: true }).slots);

beforeEach(() => vi.stubEnv("TZ", "UTC"));
afterEach(() => vi.unstubAllEnvs());

describe("AC-1 AC-6 khung giờ theo giờ VN khi máy chạy UTC", () => {
  it.each([
    ["2026-12-23T05:59:59", [], FootballSlotReason.BEFORE_SLOT],
    ["2026-12-23T06:00:00", ["2026-12-23/sang"], null],
    ["2026-12-23T10:00:00", ["2026-12-23/sang"], null],
    ["2026-12-23T10:00:01", [], FootballSlotReason.TOO_LATE],
    ["2026-12-23T11:50:00", [], FootballSlotReason.TOO_LATE],
    ["2026-12-23T12:00:00", [], FootballSlotReason.SLOT_EXPIRED],
    ["2026-12-23T17:59:59", [], FootballSlotReason.SLOT_EXPIRED],
    ["2026-12-23T18:00:00", ["2026-12-23/toi"], null],
    ["2026-12-23T22:00:00", ["2026-12-23/toi"], null],
    ["2026-12-23T22:00:01", [], FootballSlotReason.TOO_LATE],
    ["2026-12-24T00:00:00", [], FootballSlotReason.BEFORE_SLOT],
    ["2026-12-24T00:30:00", [], FootballSlotReason.BEFORE_SLOT],
  ])("%s", (text, slots, reason) => {
    expect(names(text)).toEqual(slots);
    expect(openAt(text).reason).toBe(reason);
  });

  it("M4 khung đã có kịch bản chỉ cần đủ giờ dựng", () => {
    expect(resumable("2026-12-23T10:30:00")).toEqual(["2026-12-23/sang"]);
    expect(resumable("2026-12-23T10:30:01")).toEqual([]);
    const slot = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING });
    const fresh = latestFootballStart({ slot, scripted: false }).getTime();
    const scripted = latestFootballStart({ slot, scripted: true }).getTime();
    expect([slot.buildBy.getTime() - fresh, slot.buildBy.getTime() - scripted]).toEqual([EDITION_WRITE_MS + EDITION_RENDER_MS, EDITION_RENDER_MS]);
  });

  it.each([
    [FootballEdition.MORNING, "2026-12-22T12:00:00", "2026-12-22T16:00:00"],
    [FootballEdition.EVENING, "2026-12-23T00:00:00", "2026-12-23T10:00:00"],
    [FootballEdition.COMEDY, "2026-12-25T18:00:00", "2026-12-26T18:00:00"],
  ])("M3 %s: hạn dựng và hạn đăng tách nhau", (edition, buildBy, publishBy) => {
    const slot = footballSlot({ date: "2026-12-22", edition });
    expect([slot.buildBy, slot.publishBy]).toEqual([vn(buildBy), vn(publishBy)]);
  });

  it("mốc mở khung là mốc cuối cửa sổ tin, không khai lại", () => {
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
    expect(names("2026-12-22T18:00:00")).toEqual(["2026-12-22/toi"]);
    expect(comedyNames("2026-12-22T18:00:00")).toEqual(["2026-12-22/toi", "2026-12-22/hai"]);
    expect(comedyNames("2026-12-23T09:00:00")).toEqual(["2026-12-23/sang", "2026-12-22/hai"]);
    expect(comedyNames("2026-12-25T16:00:00")).toEqual(["2026-12-22/hai"]);
    expect(comedyNames("2026-12-25T16:00:01")).toEqual([]);
    expect(comedyNames("2026-12-24T18:00:00")).toEqual(["2026-12-24/toi", "2026-12-22/hai"]);
  });

  it("lease dài hơn nhiều nhịp tim", () => {
    expect(EDITION_LEASE_MS / EDITION_HEARTBEAT_MS).toBeGreaterThanOrEqual(5);
  });
});

const record = {
  status: FootballEditionStatus.CLAIMED, token: "t", heartbeatAtMs: 1, writeAttempts: 1, renderAttempts: 0, startsAtMs: 1, expiresAtMs: 2,
  chapterId: null, videoId: null, usedStories: [], resultIds: [], reason: null,
};
const story = (url: string) => ({ titles: [url], urls: [url], official: false, publishedAt: "2026-12-22T10:00:00.000Z" });

describe("đọc bản ghi khung", () => {
  const key = "football_edition:7:2026-12-23:sang";

  it("bản ghi đúng dạng được đọc nguyên", () => {
    expect(parseFootballEdition({ key, value: record })).toEqual(record);
  });

  it("M5 bản ghi cũ thiếu trường mới vẫn đọc được", () => {
    const { writeAttempts: _write, renderAttempts: _render, ...old } = record;
    expect(parseFootballEdition({ key, value: { ...old, attempts: 2, notified: false } })).toMatchObject({ writeAttempts: 0, renderAttempts: 0 });
  });

  it("tin đã dùng giữ id; thiếu id và official vẫn đọc được", () => {
    const { official: _official, ...bare } = story("a");
    const stored = { ...record, usedStories: [{ ...story("b"), id: "abc12345" }, bare] };
    expect(parseFootballEdition({ key, value: stored }).usedStories).toEqual([{ ...story("b"), id: "abc12345" }, story("a")]);
  });

  it.each([
    ["null", null],
    ["mảng", []],
    ["trạng thái lạ", { ...record, status: "xong" }],
    ["writeAttempts là chuỗi", { ...record, writeAttempts: "1" }],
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
  const times = { startsAtMs: slot.startsAt.getTime(), expiresAtMs: slot.buildBy.getTime() };
  const done = { ...record, status: FootballEditionStatus.DONE, chapterId: 1, videoId: 1, ...times };

  return { key: `football_edition:7:${date}:${edition}`, date, edition, record: { ...done, ...patch } };
}

const videoStates = (states: [number, boolean][]) => new Map<number, FootballVideoState>(states.map(([id, published]) => [id, { published }]));

describe("AC-2 M7 lịch sử cho khung sau", () => {
  const slot = footballSlot({ date: "2026-12-23", edition: FootballEdition.EVENING });
  const nowMs = slot.startsAt.getTime();
  const used = { usedStories: [story("x")], resultIds: [9] };
  const nothing = { used: [], reportedResults: undefined, lastEditionAt: undefined };

  it("bản đã đăng tính dù đã quá hạn đăng; bản chưa đăng quá hạn đăng thì không", () => {
    const entries = [entry({ date: "2026-12-22", edition: FootballEdition.EVENING, patch: used })];
    const published = footballHistory({ entries, slot, nowMs, videos: videoStates([[1, true]]) });
    expect(published).toEqual({ used: [story("x")], reportedResults: [9], lastEditionAt: footballSlot({ date: "2026-12-22", edition: FootballEdition.EVENING }).startsAt });
    expect(footballHistory({ entries, slot, nowMs, videos: videoStates([[1, false]]) })).toEqual(nothing);
  });

  it("khoá trận giải ngoài FPL của bản đã nêu đi theo lịch sử; bản ghi cũ thiếu trường vẫn đọc được", () => {
    const entries = [entry({ date: "2026-12-22", edition: FootballEdition.EVENING, patch: { ...used, matchKeys: ["a|b:22/12"] } })];

    expect(footballHistory({ entries, slot, nowMs, videos: videoStates([[1, true]]) }).reportedMatches).toEqual(["a|b:22/12"]);
    const old = [entry({ date: "2026-12-22", edition: FootballEdition.EVENING, patch: used })];
    expect(footballHistory({ entries: old, slot, nowMs, videos: videoStates([[1, true]]) }).reportedMatches).toBeUndefined();
  });

  it("bản chưa đăng còn hạn đăng thì tính; video đã bị xoá thì không", () => {
    const morningNow = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING }).buildBy.getTime();
    const later = footballSlot({ date: "2026-12-23", edition: FootballEdition.EVENING });
    const entries = [entry({ date: "2026-12-23", edition: FootballEdition.MORNING, patch: used })];
    expect(footballHistory({ entries, slot: later, nowMs: morningNow, videos: videoStates([[1, false]]) }).used).toEqual([story("x")]);
    expect(footballHistory({ entries, slot: later, nowMs: morningNow, videos: videoStates([]) })).toEqual(nothing);
  });

  it.each([
    ["hết lượt dựng", { status: FootballEditionStatus.FAILED, renderAttempts: 3 }],
    ["hết hạn", { status: FootballEditionStatus.EXPIRED }],
    ["chưa tới kịch bản", { status: FootballEditionStatus.COLLECTED, chapterId: null, videoId: null }],
  ])("%s không tính", (_name, patch) => {
    const morning = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING });
    const entries = [entry({ date: "2026-12-23", edition: FootballEdition.MORNING, patch: { ...used, ...patch } })];
    const history = footballHistory({ entries, slot, nowMs: morning.startsAt.getTime(), videos: videoStates([[1, false]]) });
    expect(history).toEqual(nothing);
  });

  it("chính khung này, khung quá cũ và khác loại không tính", () => {
    const entries = [
      entry({ date: "2026-12-23", edition: FootballEdition.EVENING, patch: used }),
      entry({ date: "2026-12-10", edition: FootballEdition.EVENING, patch: used }),
      entry({ date: "2026-12-22", edition: FootballEdition.COMEDY, patch: used }),
    ];
    expect(footballHistory({ entries, slot, nowMs, videos: videoStates([[1, true]]) })).toEqual(nothing);
  });

  it("bản sáng bị bỏ thì cửa sổ bản tối nối từ bản tối hôm trước; gộp id trận không lặp", () => {
    const entries = [
      entry({ date: "2026-12-22", edition: FootballEdition.EVENING, patch: { resultIds: [1, 2], usedStories: [story("a")] } }),
      entry({ date: "2026-12-22", edition: FootballEdition.MORNING, patch: { resultIds: [2, 3] } }),
      entry({ date: "2026-12-23", edition: FootballEdition.MORNING, patch: { status: FootballEditionStatus.SKIPPED, chapterId: null, videoId: null, ...used } }),
    ];
    const history = footballHistory({ entries, slot, nowMs, videos: videoStates([[1, true]]) });
    expect(history.reportedResults?.toSorted()).toEqual([1, 2, 3]);
    const window = footballNewsWindow({ date: slot.date, edition: slot.edition, lastEditionAt: history.lastEditionAt });
    expect(window.start).toEqual(footballSlot({ date: "2026-12-22", edition: FootballEdition.EVENING }).startsAt);
  });
});

describe("M6 tin báo theo khung", () => {
  const slot = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING });
  const key = "football_edition:7:2026-12-23:sang";
  const afterBuild = slot.buildBy.getTime();
  const sinceMs = slot.startsAt.getTime() - 1;
  const notice = ({ patch, nowMs = afterBuild }: { patch: object | null; nowMs?: number }) =>
    footballSlotNotice({ key, slot, record: patch ? { ...record, ...patch } : null, nowMs, sinceMs });

  it("bỏ, hết hạn, hết lượt và lỡ hẳn đều có tin; xong hoặc đang chạy thì không", () => {
    expect(notice({ patch: { status: FootballEditionStatus.SKIPPED, reason: "3 <tin>" } })).toContain("3 &lt;tin&gt;");
    expect(notice({ patch: { status: FootballEditionStatus.EXPIRED } })).toContain("2026-12-23");
    expect(notice({ patch: { status: FootballEditionStatus.FAILED, writeAttempts: 3 }, nowMs: sinceMs + 2 })).toContain("hết lượt");
    expect(notice({ patch: null })).toContain("Lỡ bản tin sáng 2026-12-23: không có nhịp nào chạy kịp giờ");
    expect(notice({ patch: { status: FootballEditionStatus.DONE } })).toBeNull();
    expect(notice({ patch: { heartbeatAtMs: afterBuild } })).toBeNull();
    expect(notice({ patch: null, nowMs: afterBuild - 1 })).toBeNull();
  });

  it("không báo lỡ cho khung mở trước khi bộ bật tự chạy, hoặc khi chưa bật", () => {
    const base = { key, slot, record: null, nowMs: afterBuild };
    expect(footballSlotNotice({ ...base, sinceMs: slot.startsAt.getTime() + 1 })).toBeNull();
    expect(footballSlotNotice({ ...base, sinceMs: null })).toBeNull();
  });

  it("chỉ xét khung đã mở và quá hạn dựng chưa lâu", () => {
    const nowMs = footballSlot({ date: "2026-12-23", edition: FootballEdition.EVENING }).startsAt.getTime();
    const listed = slotNames(footballNoticeSlots({ nowMs, comedy: false }));
    expect(listed).toEqual(expect.arrayContaining(["2026-12-16/toi", "2026-12-23/sang", "2026-12-23/toi"]));
    expect(listed).not.toContain("2026-12-16/sang");
    expect(listed).not.toContain("2026-12-24/sang");
    expect(listed).toHaveLength(15);
  });
});
