import { describe, expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot, type EdlShot } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";
import { cameraFilter } from "./scene-grade";
import { artCacheKey, lockStillArtGroups, memoByKey, uniqueArtCount, uniqueArtImages } from "./history-art-cache";

describe("artCacheKey — khoá nội dung tranh (AC-1)", () => {
  it("cùng artQuery+artPrompt → cùng khoá (kể cả hai shot khác nhau, vd phần do splitLong chia)", () => {
    const a = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant charging" });
    const b = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant charging" });
    expect(a).toBe(b);
  });

  it("artQuery hoặc artPrompt khác → khoá khác", () => {
    const a = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant charging" });
    const b = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant retreating" });
    expect(a).not.toBe(b);
  });

  it("cả hai trường rỗng/thiếu vẫn ra một khoá ổn định (không ném lỗi)", () => {
    expect(artCacheKey({})).toBe(artCacheKey({ artQuery: undefined, artPrompt: undefined }));
  });
});

describe("memoByKey — nhớ kết quả theo khoá, dùng chung lần gọi song song (AC-1)", () => {
  it("nhiều lời gọi cùng khoá chạy song song (như trong pool) → fn chỉ chạy MỘT lần, mọi lời gọi nhận cùng kết quả", async () => {
    const fn = vi.fn(async (job: { key: string }) => `kết quả của ${job.key}`);
    const cached = memoByKey(fn);
    const [r1, r2, r3] = await Promise.all([cached({ key: "k1" }), cached({ key: "k1" }), cached({ key: "k1" })]);
    expect(r1).toBe("kết quả của k1");
    expect(r2).toBe(r1);
    expect(r3).toBe(r1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("khoá khác → chạy riêng, không dùng nhầm kết quả của khoá kia", async () => {
    const fn = vi.fn(async (job: { key: string }) => job.key.toUpperCase());
    const cached = memoByKey(fn);
    const [a, b] = await Promise.all([cached({ key: "a" }), cached({ key: "b" })]);
    expect(a).toBe("A");
    expect(b).toBe("B");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("lỗi ở lần gọi đầu → khoá bị xoá khỏi bộ nhớ, lần gọi SAU thử lại thật (không kẹt lỗi vĩnh viễn)", async () => {
    const fn = vi.fn(async (job: { key: string }) => {
      if (fn.mock.calls.length === 1) throw new Error("Commons 503 tạm thời");
      return `ảnh của ${job.key}`;
    });
    const cached = memoByKey(fn);
    await expect(cached({ key: "k1" })).rejects.toThrow("Commons 503 tạm thời");
    await expect(cached({ key: "k1" })).resolves.toBe("ảnh của k1");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("hai lời gọi song song cùng khoá đang lỗi → cả hai cùng nhận lỗi đó (không có lời gọi nào âm thầm thành công khác)", async () => {
    const boom = new Error("hết lượt vẽ");
    const fn = vi.fn(async () => {
      throw boom;
    });
    const cached = memoByKey(fn);
    const [r1, r2] = await Promise.allSettled([cached({ key: "k1" }), cached({ key: "k1" })]);
    expect(r1).toMatchObject({ status: "rejected", reason: boom });
    expect(r2).toMatchObject({ status: "rejected", reason: boom });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("uniqueArtCount — số ảnh tranh KHÁC NHAU thật sự dùng (AC-4)", () => {
  it("nhiều cảnh dùng chung một file (cùng khoá) chỉ tính 1", () => {
    const images = [{ file: "art/aaa/art-ai.jpg" }, { file: "art/aaa/art-ai.jpg" }, { file: "art/bbb/art-ai.jpg" }];
    expect(uniqueArtCount(images)).toBe(2);
  });

  it("danh sách rỗng → 0", () => {
    expect(uniqueArtCount([])).toBe(0);
  });
});

describe("uniqueArtImages — giữ ảnh gặp TRƯỚC theo file (review vòng 1 minor-a)", () => {
  it("lọc trùng theo file, giữ đúng bản ghi gặp trước", () => {
    const a = { file: "art/aaa/art-ai.jpg", model: "grok-2-image" };
    const b = { file: "art/aaa/art-ai.jpg", model: "khác hẳn nhưng cùng file thì vẫn coi là trùng" };
    const c = { file: "art/bbb/art-ai.jpg", model: "gpt-image-1" };
    expect(uniqueArtImages([a, b, c])).toEqual([a, c]);
  });
});

describe("lockStillArtGroups — review vòng 1 AC-2: ép camera đứng yên Ở ĐÚNG EDL (chỗ styleOverrideFor thật đọc)", () => {
  const shot = (o: Partial<Shot> & { kind: Shot["kind"] }): Shot => ({ from: 0, to: 1, start: 0, end: 5, camera: "hold", sfx: [], ...o });

  /** EDL "AI Film Editor" giả: mỗi phần của CÙNG một tranh được AI cho một camera KHÁC nhau (như review mô tả) để kiểm `lockStillArtGroups` có ép lại đúng không. */
  const fakeFilmEditorEdl = (shots: Shot[]): ReturnType<typeof defaultEdl> => {
    const directorShots: DirectorShot[] = shots.map((s, i) => ({ id: shotIdOf(i), start: s.start, end: s.end, kind: s.kind, camera: s.camera }));
    const base = defaultEdl(directorShots, "lich-su");
    const aiCameras: EdlShot["camera"][] = [
      { move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 },
      { move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 },
      { move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 },
      { move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 },
    ];
    const aiTransitions: EdlShot["transitionIn"]["type"][] = ["smoke", "ink", "dip_black", "ink"];
    return { ...base, shots: base.shots.map((edlShot, i) => ({ ...edlShot, camera: aiCameras[i % aiCameras.length], transitionIn: { type: aiTransitions[i % aiTransitions.length], seconds: 0.4 } })) };
  };

  it("4 phần của CÙNG một tranh dài, Film Editor AI cho mỗi phần camera/chuyển cảnh khác nhau → MỌI phần ra camera 'hold' giống nhau ở mức filter ffmpeg thật, 3 chuyển cảnh GIỮA các phần bị ép cắt thẳng (phần đầu giữ nguyên cách AI vào tranh)", () => {
    const parts = Array.from({ length: 4 }, (_, i) => shot({ kind: "art", start: i * 5, end: i * 5 + 5, artQuery: "voi chiến", artPrompt: "elephant charging" }));
    const edl = fakeFilmEditorEdl(parts);
    const locked = lockStillArtGroups({ edl, shots: parts });

    // Mức filter ffmpeg THẬT (không chỉ so chuỗi camera.move): mọi phần phải ra cùng một chuỗi zoompan đứng yên.
    const filters = locked.shots.map((s) => cameraFilter(s.camera, 150, 1920, 1080));
    expect(new Set(filters).size).toBe(1);
    expect(filters[0]).toMatch(/^zoompan=z=1\.02:/);
    expect(filters[0]).not.toMatch(/on\//); // không có biểu thức pan (x đổi theo on/frames) — không giật/rung

    // Phần đầu (index 0, cách VÀO tranh) giữ nguyên chuyển cảnh AI chọn ("smoke"); 3 chuyển cảnh GIỮA các phần
    // cùng tranh (index 1,2,3, nối tiếp phần trước CÙNG khoá) bị ép cắt thẳng, không ink/smoke/dip_black.
    expect(locked.shots[0].transitionIn.type).toBe("smoke");
    expect(locked.shots[1].transitionIn.type).toBe("cut");
    expect(locked.shots[2].transitionIn.type).toBe("cut");
    expect(locked.shots[3].transitionIn.type).toBe("cut");
  });

  it("cảnh tranh ĐƠN LẺ (không bị splitLong chia, không có phần nào cùng khoá) → giữ camera/chuyển cảnh Film Editor AI chọn, không bị ép", () => {
    const parts = [shot({ kind: "art", artQuery: "voi chiến", artPrompt: "elephant charging" }), shot({ kind: "art", artQuery: "thuyền rồng", artPrompt: "dragon boat" })];
    const edl = fakeFilmEditorEdl(parts);
    const locked = lockStillArtGroups({ edl, shots: parts });
    expect(locked.shots[0].camera.move).toBe("push_in");
    expect(locked.shots[1].camera.move).toBe("pan_right");
    expect(locked.shots[1].transitionIn.type).toBe("ink");
  });

  it("cảnh KHÔNG phải 'art' (map) dù liên tiếp cùng camera → không chạm (chỉ áp cho cảnh tranh)", () => {
    const parts = [shot({ kind: "map", places: [] }), shot({ kind: "map", places: [] })];
    const edl = fakeFilmEditorEdl(parts);
    const locked = lockStillArtGroups({ edl, shots: parts });
    expect(locked.shots[0].camera.move).toBe("push_in");
    expect(locked.shots[1].camera.move).toBe("pan_right");
  });
});
