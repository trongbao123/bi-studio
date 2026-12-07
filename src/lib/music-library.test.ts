import { beforeEach, describe, expect, it, vi } from "vitest";

/** DB giả: một bảng `app_settings` trong bộ nhớ. `select` trả ảnh chụp tại lúc gọi rồi nhường một nhịp (để hai thao tác chồng nhau thấy dữ liệu cũ như hai tiến trình thật). */
const fake = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  writes: [] as { key: string; value: unknown }[],
}));

/** Lấy khoá `music_library:<kênh>` từ điều kiện `eq(appSettings.key, khoá)` của drizzle. */
function keyOfCondition(condition: unknown): string {
  const found: string[] = [];
  const seen = new Set<unknown>();
  const visit = (node: unknown): void => {
    if (typeof node === "string" && node.startsWith("music_library:")) found.push(node);
    else if (node && typeof node === "object" && !seen.has(node)) {
      seen.add(node);
      Object.values(node).forEach(visit);
    }
  };
  visit(condition);
  return found[0] ?? "";
}

vi.mock("@/db", () => ({
  db: () => ({
    select: () => {
      let key = "";
      const self = {
        from: () => self,
        where: (condition: unknown) => {
          key = keyOfCondition(condition);
          return self;
        },
        then: (resolve: (rows: unknown[]) => void) => {
          const snapshot = structuredClone(fake.store.get(key));
          setTimeout(() => resolve(snapshot === undefined ? [] : [{ value: snapshot }]), 0);
        },
      };
      return self;
    },
    insert: () => ({
      values: (row: { key: string; value: unknown }) => ({
        onConflictDoUpdate: async (args: { set: { value: unknown } }) => {
          fake.writes.push({ key: row.key, value: args.set.value });
          fake.store.set(row.key, args.set.value);
        },
      }),
    }),
    update: () => ({
      set: (values: { value: unknown }) => ({
        where: async (condition: unknown) => {
          const key = keyOfCondition(condition);
          fake.writes.push({ key, value: values.value });
          fake.store.set(key, values.value);
        },
      }),
    }),
  }),
}));

import {
  addPendingTracks,
  decideMusicTrack,
  MUSIC_MOODS,
  MUSIC_PROMPTS,
  MUSIC_TRACK_CAPS,
  moodsNeedingTracks,
  musicLibraryKey,
  readMusicLibrary,
  type MusicTrack,
  type MusicTrackStatus,
} from "./music-library";

let sequence = 0;
function track(overrides: Partial<MusicTrack> & { mood: string; status: MusicTrackStatus }): MusicTrack {
  sequence += 1;
  return {
    id: `t${sequence}`,
    channel: "chuyen-doi",
    prompt: "p",
    asset: `a${sequence}.mp3`,
    url: `https://example.test/a${sequence}.mp3`,
    durationSec: 40,
    lufs: -18,
    createdAt: "2026-12-07T00:00:00.000Z",
    ...overrides,
  };
}

function many(count: number, status: MusicTrackStatus, mood = "calm", channel = "chuyen-doi"): MusicTrack[] {
  return Array.from({ length: count }, () => track({ mood, status, channel }));
}

function need(channel: string, tracks: MusicTrack[], mood: string): number {
  return moodsNeedingTracks({ channel, tracks }).find((entry) => entry.mood === mood)?.count ?? 0;
}

beforeEach(() => {
  fake.store.clear();
  fake.writes.length = 0;
  sequence = 0;
});

describe("hằng số thư viện nhạc (AC-1, AC-3)", () => {
  it("trần 3 duyệt / 3 chờ / 12 tổng, mỗi lượt tối đa 3 bài", () => {
    expect(MUSIC_TRACK_CAPS).toEqual({ approved: 3, pending: 3, total: 12, perRun: 3 });
  });

  it("khoá app_settings theo kênh", () => {
    expect(musicLibraryKey("chuyen-doi")).toBe("music_library:chuyen-doi");
    expect(musicLibraryKey("lich-su")).not.toBe(musicLibraryKey("chuyen-doi"));
  });

  it("mood mỗi kênh khớp bảng mood của pipeline", () => {
    expect([...MUSIC_MOODS["chuyen-doi"]]).toEqual(["calm", "tension", "elegy", "hope"]);
    expect([...MUSIC_MOODS["lich-su"]]).toEqual(["calm", "march", "battle", "elegy"]);
  });

  it("mỗi mood có prompt riêng, không lời", () => {
    for (const [channel, moods] of Object.entries(MUSIC_MOODS)) {
      for (const mood of moods) expect(MUSIC_PROMPTS[channel][mood], `${channel}/${mood}`).toMatch(/no vocals/i);
    }
  });
});

describe("moodsNeedingTracks (AC-1, AC-3; case 1, 2)", () => {
  it("thư viện trống: mọi mood của kênh cần đủ 3 bài (trần mỗi lượt)", () => {
    const result = moodsNeedingTracks({ channel: "chuyen-doi", tracks: [] });
    expect(result.map((entry) => entry.mood).sort()).toEqual(["calm", "elegy", "hope", "tension"]);
    for (const entry of result) expect(entry.count).toBe(3);
  });

  it("kênh lịch sử dùng bảng mood của lịch sử", () => {
    expect(moodsNeedingTracks({ channel: "lich-su", tracks: [] }).map((entry) => entry.mood).sort()).toEqual(["battle", "calm", "elegy", "march"]);
  });

  it("biên: 3 bài đã duyệt thì mood đó không cần sinh", () => {
    expect(need("chuyen-doi", many(3, "approved"), "calm")).toBe(0);
  });

  it("biên: 2 duyệt + 3 chờ (đầy hàng chờ) thì không cần", () => {
    expect(need("chuyen-doi", [...many(2, "approved"), ...many(3, "pending")], "calm")).toBe(0);
  });

  it("case 1: 2 duyệt + 1 chờ + 2 bỏ (tổng 5) cần đúng 2 bài", () => {
    const tracks = [...many(2, "approved"), ...many(1, "pending"), ...many(2, "rejected")];
    expect(need("chuyen-doi", tracks, "calm")).toBe(2);
  });

  it("2 duyệt + 1 chờ cần 2 bài", () => {
    expect(need("chuyen-doi", [...many(2, "approved"), ...many(1, "pending")], "calm")).toBe(2);
  });

  it("chỉ có bài chờ: số cần = 3 trừ số chờ", () => {
    expect(need("chuyen-doi", many(2, "pending"), "calm")).toBe(1);
  });

  it("bài bị bỏ không chiếm chỗ hàng chờ hay hàng duyệt", () => {
    expect(need("chuyen-doi", many(5, "rejected"), "calm")).toBe(3);
  });

  it("case 2: tổng 12 (10 bỏ + 2 duyệt) thì không sinh thêm", () => {
    const tracks = [...many(10, "rejected", "elegy"), ...many(2, "approved", "elegy")];
    expect(need("chuyen-doi", tracks, "elegy")).toBe(0);
  });

  it("biên tổng: còn 1 chỗ dưới trần 12 thì chỉ sinh 1 dù hàng chờ trống", () => {
    expect(need("chuyen-doi", many(11, "rejected"), "calm")).toBe(1);
  });

  it("biên tổng: còn 2 chỗ dưới trần 12 thì sinh 2", () => {
    expect(need("chuyen-doi", many(10, "rejected"), "calm")).toBe(2);
  });

  it("đếm theo từng mood, mood khác không ảnh hưởng nhau", () => {
    const tracks = [...many(3, "approved", "calm"), ...many(1, "pending", "tension")];
    expect(need("chuyen-doi", tracks, "calm")).toBe(0);
    expect(need("chuyen-doi", tracks, "tension")).toBe(2);
    expect(need("chuyen-doi", tracks, "hope")).toBe(3);
  });

  it("mood ngoài bảng của kênh bị bỏ, không thành mood cần sinh", () => {
    const result = moodsNeedingTracks({ channel: "chuyen-doi", tracks: many(1, "pending", "xyz") });
    expect(result.map((entry) => entry.mood)).not.toContain("xyz");
    expect(moodsNeedingTracks({ channel: "lich-su", tracks: [] }).map((entry) => entry.mood)).not.toContain("hope");
  });

  it("kênh lạ không có mood nào cần sinh", () => {
    expect(moodsNeedingTracks({ channel: "khong-co", tracks: [] })).toEqual([]);
  });
});

describe("readMusicLibrary", () => {
  it("chưa có bản ghi thì trả mảng rỗng", async () => {
    expect(await readMusicLibrary("chuyen-doi")).toEqual([]);
  });

  it("đọc đúng bài đã lưu theo kênh", async () => {
    const mine = track({ mood: "calm", status: "pending" });
    fake.store.set("music_library:chuyen-doi", [mine]);
    fake.store.set("music_library:lich-su", [track({ mood: "march", status: "approved", channel: "lich-su" })]);
    expect(await readMusicLibrary("chuyen-doi")).toEqual([mine]);
  });
});

describe("addPendingTracks (AC-1)", () => {
  it("thêm bài mới vào khoá của kênh, giữ nguyên bài cũ", async () => {
    const old = track({ mood: "calm", status: "approved" });
    fake.store.set("music_library:chuyen-doi", [old]);
    const fresh = track({ mood: "calm", status: "pending" });
    await addPendingTracks("chuyen-doi", [fresh]);
    expect(await readMusicLibrary("chuyen-doi")).toEqual([old, fresh]);
    expect(fake.writes.every((write) => write.key === "music_library:chuyen-doi")).toBe(true);
  });

  it("thư viện chưa có thì tạo mới", async () => {
    const fresh = track({ mood: "hope", status: "pending" });
    await addPendingTracks("chuyen-doi", [fresh]);
    expect(await readMusicLibrary("chuyen-doi")).toEqual([fresh]);
  });
});

describe("decideMusicTrack (AC-4; case 3, 4)", () => {
  it("duyệt bài chờ: trả true, đổi trạng thái, ghi giờ quyết định, bài khác y nguyên", async () => {
    const target = track({ mood: "calm", status: "pending" });
    const other = track({ mood: "calm", status: "pending" });
    fake.store.set("music_library:chuyen-doi", [target, other]);
    expect(await decideMusicTrack({ channel: "chuyen-doi", id: target.id, status: "approved" })).toBe(true);
    const [decided, untouched] = await readMusicLibrary("chuyen-doi");
    expect(decided).toMatchObject({ id: target.id, status: "approved" });
    expect(typeof decided.decidedAt).toBe("string");
    expect(Number.isNaN(Date.parse(decided.decidedAt!))).toBe(false);
    expect(untouched).toEqual(other);
  });

  it("bỏ qua bài: trạng thái rejected", async () => {
    const target = track({ mood: "calm", status: "pending" });
    fake.store.set("music_library:chuyen-doi", [target]);
    expect(await decideMusicTrack({ channel: "chuyen-doi", id: target.id, status: "rejected" })).toBe(true);
    expect((await readMusicLibrary("chuyen-doi"))[0].status).toBe("rejected");
  });

  it("case 4: id không tồn tại trả false và không ghi gì", async () => {
    fake.store.set("music_library:chuyen-doi", [track({ mood: "calm", status: "pending" })]);
    const before = structuredClone(fake.store.get("music_library:chuyen-doi"));
    expect(await decideMusicTrack({ channel: "chuyen-doi", id: "khong-co", status: "approved" })).toBe(false);
    expect(fake.writes).toEqual([]);
    expect(fake.store.get("music_library:chuyen-doi")).toEqual(before);
  });

  it("id của kênh khác không duyệt được qua kênh này", async () => {
    const other = track({ mood: "march", status: "pending", channel: "lich-su" });
    fake.store.set("music_library:lich-su", [other]);
    expect(await decideMusicTrack({ channel: "chuyen-doi", id: other.id, status: "approved" })).toBe(false);
    expect((await readMusicLibrary("lich-su"))[0].status).toBe("pending");
  });

  it("case 3: Studio duyệt bài A trong lúc daily thêm bài B — cả hai còn nguyên", async () => {
    const a = track({ mood: "calm", status: "pending" });
    const b = track({ mood: "tension", status: "pending" });
    fake.store.set("music_library:chuyen-doi", [a]);
    await Promise.all([
      decideMusicTrack({ channel: "chuyen-doi", id: a.id, status: "approved" }),
      addPendingTracks("chuyen-doi", [b]),
    ]);
    const library = await readMusicLibrary("chuyen-doi");
    expect(library.find((entry) => entry.id === a.id)?.status).toBe("approved");
    expect(library.find((entry) => entry.id === b.id)?.status).toBe("pending");
    expect(library).toHaveLength(2);
  });

  it("case 3: hai tab duyệt hai bài khác nhau cùng lúc — không mất quyết định nào", async () => {
    const a = track({ mood: "calm", status: "pending" });
    const b = track({ mood: "calm", status: "pending" });
    fake.store.set("music_library:chuyen-doi", [a, b]);
    await Promise.all([
      decideMusicTrack({ channel: "chuyen-doi", id: a.id, status: "approved" }),
      decideMusicTrack({ channel: "chuyen-doi", id: b.id, status: "rejected" }),
    ]);
    const library = await readMusicLibrary("chuyen-doi");
    expect(library.find((entry) => entry.id === a.id)?.status).toBe("approved");
    expect(library.find((entry) => entry.id === b.id)?.status).toBe("rejected");
  });
});
