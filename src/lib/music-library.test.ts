import { beforeEach, describe, expect, it, vi } from "vitest";

/** DB giả: một bảng `app_settings` trong bộ nhớ. `select` trả ảnh chụp tại lúc gọi rồi nhường một nhịp (để hai thao tác chồng nhau thấy dữ liệu cũ như hai tiến trình thật). */
const fake = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  writes: [] as { key: string; value: unknown }[],
  /** Mỗi lần `select` (đọc) — ghi đồng thời phải KHÔNG đọc-rồi-ghi nên bộ đếm này phải đứng yên. */
  selects: 0,
  /** Số dòng mà câu UPDATE giả coi là khớp `where` (Postgres thật trả qua `returning`). */
  updateMatches: [{ key: "k" }] as { key: string }[],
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
      fake.selects += 1;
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
          fake.writes.push({ key: row.key, value: { inserted: row.value, merge: args.set.value } });
        },
      }),
    }),
    update: () => ({
      set: (values: { value: unknown }) => ({
        where: (condition: unknown) => {
          fake.writes.push({ key: keyOfCondition(condition), value: { merge: values.value, condition } });
          return { returning: async () => fake.updateMatches };
        },
      }),
    }),
  }),
}));

import { PgDialect } from "drizzle-orm/pg-core";
import {
  addPendingTracks,
  decideMusicTrack,
  isPlayableMusicUrl,
  MUSIC_MOODS,
  MUSIC_PROMPTS,
  MUSIC_TRACK_CAPS,
  moodsNeedingTracks,
  musicLibraryKey,
  readMusicLibrary,
  type MusicTrack,
  type MusicTrackStatus,
} from "./music-library";

/** Câu SQL + tham số thật drizzle sẽ gửi Postgres (kiểm hình dạng câu ghi nguyên tử; hành vi thật do live test trên Postgres). */
function render(node: unknown): { text: string; params: unknown[] } {
  const { sql, params } = new PgDialect().sqlToQuery(node as Parameters<PgDialect["sqlToQuery"]>[0]);
  return { text: sql, params };
}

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
  fake.selects = 0;
  fake.updateMatches = [{ key: "k" }];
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
  it("một câu upsert duy nhất theo khoá của kênh, bài mới là giá trị chèn khi thư viện chưa có", async () => {
    const fresh = track({ mood: "hope", status: "pending" });
    await addPendingTracks("chuyen-doi", [fresh]);
    expect(fake.writes).toHaveLength(1);
    expect(fake.writes[0].key).toBe("music_library:chuyen-doi");
    expect((fake.writes[0].value as { inserted: unknown }).inserted).toEqual([fresh]);
  });

  it("nối vào mảng hiện có ngay trong SQL, loại trùng id, không đọc trước (case 3)", async () => {
    await addPendingTracks("chuyen-doi", [track({ mood: "calm", status: "pending" })]);
    const { merge } = fake.writes[0].value as { merge: unknown };
    const { text } = render(merge);
    expect(text).toContain("jsonb_array_elements");
    expect(text).toContain("not exists");
    expect(text).toContain("excluded");
    expect(fake.selects).toBe(0);
  });

  it("không có bài nào thì không ghi", async () => {
    await addPendingTracks("chuyen-doi", []);
    expect(fake.writes).toEqual([]);
  });
});

describe("decideMusicTrack (AC-4; case 3, 4)", () => {
  it("duyệt bài: một câu UPDATE theo id, trả true, ghi giờ quyết định dạng ISO", async () => {
    expect(await decideMusicTrack({ channel: "chuyen-doi", id: "t7", status: "approved" })).toBe(true);
    expect(fake.writes).toHaveLength(1);
    expect(fake.writes[0].key).toBe("music_library:chuyen-doi");
    const { merge, condition } = fake.writes[0].value as { merge: unknown; condition: unknown };
    const { text, params } = render(merge);
    expect(text).toContain("jsonb_array_elements");
    expect(params).toContain("t7");
    const patch = JSON.parse(params.find((param) => typeof param === "string" && param.includes("decidedAt")) as string);
    expect(patch.status).toBe("approved");
    expect(Number.isNaN(Date.parse(patch.decidedAt))).toBe(false);
    expect(render(condition).params).toContain("music_library:chuyen-doi");
  });

  it("bỏ qua bài: trạng thái rejected nằm trong phần vá", async () => {
    expect(await decideMusicTrack({ channel: "chuyen-doi", id: "t7", status: "rejected" })).toBe(true);
    const { merge } = fake.writes[0].value as { merge: unknown };
    expect(render(merge).params.some((param) => typeof param === "string" && param.includes('"status":"rejected"'))).toBe(true);
  });

  it("case 4: id không có trong thư viện (UPDATE không khớp dòng nào) trả false", async () => {
    fake.updateMatches = [];
    expect(await decideMusicTrack({ channel: "chuyen-doi", id: "khong-co", status: "approved" })).toBe(false);
  });

  it("điều kiện WHERE đòi thư viện đang chứa id (không ghi khi id lạ hay thuộc kênh khác)", async () => {
    await decideMusicTrack({ channel: "chuyen-doi", id: "t7", status: "approved" });
    const { condition } = fake.writes[0].value as { condition: unknown };
    const { text, params } = render(condition);
    expect(text).toContain("@>");
    expect(params.some((param) => typeof param === "string" && param.includes('"id":"t7"'))).toBe(true);
  });

  it("case 3: Studio duyệt A trong lúc daily thêm B — mỗi bên đúng một lời gọi ghi, không bên nào đọc-rồi-ghi", async () => {
    await Promise.all([
      decideMusicTrack({ channel: "chuyen-doi", id: "a", status: "approved" }),
      addPendingTracks("chuyen-doi", [track({ mood: "tension", status: "pending" })]),
    ]);
    expect(fake.selects).toBe(0);
    expect(fake.writes).toHaveLength(2);
    expect(new Set(fake.writes.map((write) => write.key))).toEqual(new Set(["music_library:chuyen-doi"]));
  });

  it("case 3: hai tab duyệt hai bài khác nhau — hai câu UPDATE riêng theo id, không ghi đè cả mảng", async () => {
    await Promise.all([
      decideMusicTrack({ channel: "chuyen-doi", id: "a", status: "approved" }),
      decideMusicTrack({ channel: "chuyen-doi", id: "b", status: "rejected" }),
    ]);
    expect(fake.selects).toBe(0);
    expect(fake.writes).toHaveLength(2);
    const ids = fake.writes.map((write) => render((write.value as { merge: unknown }).merge).params.filter((param) => param === "a" || param === "b"));
    expect(ids).toEqual([["a"], ["b"]]);
  });
});

describe("isPlayableMusicUrl — dữ liệu DB hỏng không làm trang lỗi (MINOR 3)", () => {
  it("URL github.com là phát được", () => {
    expect(isPlayableMusicUrl("https://github.com/o/r/releases/download/music-library/a.mp3")).toBe(true);
  });

  it.each([null, undefined, 42, {}, [], ""])("giá trị %j không phải chuỗi URL thì không ném và không phát", (value) => {
    expect(() => isPlayableMusicUrl(value as unknown as string)).not.toThrow();
    expect(isPlayableMusicUrl(value as unknown as string)).toBe(false);
  });

  it("URL ngoài github.com không phát", () => {
    expect(isPlayableMusicUrl("https://evil.test/a.mp3")).toBe(false);
  });
});
