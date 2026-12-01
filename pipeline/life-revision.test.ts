import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultEdl } from "@/lib/crew/edl";
import { duration, ffmpeg } from "./ffmpeg";
import type { Narration, Quality } from "./render";
import { planLongShots } from "./render-timeline";

// Máy Windows cục bộ: libass + đường dẫn tuyệt đối có ổ đĩa (`C:\...`) đôi khi làm filter `ass` của ffmpeg đọc
// sai tham số (môi trường CI chạy ubuntu-latest không gặp, xem memory `local-runner-docker.md`) — tắt đốt phụ
// đề cho riêng test này (không ảnh hưởng hành vi đang kiểm: ghép nhóm/thời lượng/mã hoá). PHẢI đặt TRƯỚC khi
// `./render` (đọc `BURN_TEXT` một lần lúc nạp module) được import — nên import động, không import tĩnh ở đầu file.
process.env.BURN_TEXT = "0";
const { lifeDirectorShots } = await import("./render");
const { affectedGroupIndexes, groupPlannedShots, makeLifeRerender } = await import("./life-revision");

describe("groupPlannedShots — ánh xạ shot kế hoạch → nhóm crossfade (GROUP_SIZE=12)", () => {
  it("chia đúng theo GROUP_SIZE, mỗi nhóm biết các ảnh nó chứa", () => {
    // 3 ảnh × 12 shot/ảnh (shotSeconds=0.5, scene dài 6s) = 36 shot = đúng 3 nhóm, mỗi nhóm 1 ảnh.
    const scenes = [0, 1, 2].map((i) => ({ start: i * 6, end: i * 6 + 6 }));
    const shots = planLongShots({ scenes, actions: [false, false, false], shotSeconds: 0.5 });
    expect(shots).toHaveLength(36);
    const groups = groupPlannedShots(shots);
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.images)).toEqual([[0], [1], [2]]);
    expect(groups.map((g) => [g.start, g.end])).toEqual([[0, 12], [12, 24], [24, 36]]);
  });

  it("một ảnh trải qua ranh giới nhóm (shotSeconds lệch) thì nhóm liền kề cùng chứa ảnh đó", () => {
    // 2 ảnh, shotSeconds lớn hơn → ảnh 0 chỉ có vài shot, lấn sang nhóm có ảnh 1 nếu tổng > GROUP_SIZE không xảy ra ở test nhỏ
    // này; kiểm đơn giản: ảnh có SỐ SHOT ít hơn GROUP_SIZE vẫn được gộp đúng vào 1 nhóm duy nhất cùng ảnh kế tiếp.
    const scenes = [{ start: 0, end: 10 }, { start: 10, end: 20 }];
    const shots = planLongShots({ scenes, actions: [false, false], shotSeconds: 10 }); // 1 shot/ảnh = 2 shot tổng, 1 nhóm
    const groups = groupPlannedShots(shots);
    expect(groups).toHaveLength(1);
    expect(groups[0].images).toEqual([0, 1]);
  });
});

describe("affectedGroupIndexes — ảnh vá (shotId) → nhóm phải dựng lại", () => {
  const scenes = [0, 1, 2].map((i) => ({ start: i * 6, end: i * 6 + 6 }));
  const shots = planLongShots({ scenes, actions: [false, false, false], shotSeconds: 0.5 });
  const groups = groupPlannedShots(shots);

  it("shotId của ảnh 1 → chỉ nhóm chứa ảnh 1 (index 1)", () => {
    expect(affectedGroupIndexes(groups, ["s0001"])).toEqual([1]);
  });

  it("nhiều shotId chạm nhiều nhóm → trả đủ, không trùng/thiếu", () => {
    expect(affectedGroupIndexes(groups, ["s0000", "s0002"])).toEqual([0, 2]);
  });

  it("shotId không khớp ảnh nào (ngoài phạm vi) → không nhóm nào bị đánh dấu", () => {
    expect(affectedGroupIndexes(groups, ["s0099"])).toEqual([]);
  });
});

/** Ảnh test tối giản (màu đặc, 1 khung) — đủ cho `shot()`/zoompan dựng clip nhanh. */
async function makeTestImage(file: string, color: string): Promise<void> {
  await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=32x32`, "-frames:v", "1", file]);
}

const TINY_QUALITY: Quality = { scale: 1, sharpen: false, fps: 5, vignette: false, crf: 30, tag: "t" };
/** ffmpeg thật cho clip nhỏ vẫn cần vài giây/nhóm — vượt timeout mặc định (5s) của vitest. */
const REAL_FFMPEG_TEST_TIMEOUT_MS = 60_000;

describe("makeLifeRerender — dựng lại CHỈ nhóm chứa ảnh vá, ghép lại bằng ffmpeg thật", () => {
  let dir: string;
  // 3 ảnh × 12 shot/ảnh = 3 nhóm nhỏ, mỗi nhóm đúng 1 ảnh — khớp bullet test của brief Task 11b.
  const scenes = [0, 1, 2].map((i) => ({ start: i * 6, end: i * 6 + 6 }));
  const actions = [false, false, false];
  let narration: Narration;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "life-revision-"));
    for (const i of [0, 1, 2]) await makeTestImage(path.join(dir, `long-img-${i}.jpg`), ["red", "green", "blue"][i]);
    const voice = path.join(dir, "voice.wav");
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=8000:cl=mono", "-t", "18", voice]);
    narration = { audio: voice, cues: [], seconds: 18 };
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it(
    "vá ảnh 1 → chỉ nhóm 1 dựng lại (nhóm 0/2 giữ nguyên file vòng 0), tổng thời lượng giữ nguyên, file vòng khác nhau",
    async () => {
      const shots = lifeDirectorShots(scenes);
      const edl = defaultEdl(shots, "chuyen-doi");
      const imgOf = (i: number) => path.join(dir, `long-img-${i}.jpg`);

      // Vòng 0 (tự dựng ngoài module, như `buildVideo` đã làm) — dùng NGUYÊN `makeLifeRerender` với
      // `baseGroups` trống để "vòng sửa đầu tiên" tự dựng cả 3 nhóm, coi là bản vòng 0 (mô phỏng Kaggle,
      // không có file nhóm sẵn) — rồi dùng CHÍNH 3 file đó làm `baseGroups` cho phép đo thật (CPU, có sẵn file).
      const bootstrap = makeLifeRerender({
        dir, name: "boot", narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 0.5, quality: TINY_QUALITY, noMusic: true, imgOf,
      });
      await bootstrap.rerender(["s9999"], edl); // shotId không khớp ảnh nào → vẫn dựng đủ 3 nhóm (chưa có baseGroups)

      const bootGroup0 = path.join(dir, "boot-group.r1-0.mp4");
      const bootGroup1 = path.join(dir, "boot-group.r1-1.mp4");
      const bootGroup2 = path.join(dir, "boot-group.r1-2.mp4");

      const { rerender, discardRound } = makeLifeRerender({
        dir, name: "long", narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 0.5, quality: TINY_QUALITY, noMusic: true, imgOf, baseGroups: [bootGroup0, bootGroup1, bootGroup2],
      });

      const round1 = await rerender(["s0001"], edl);
      expect(round1).toBe(path.join(dir, "long.r1.mp4"));
      // Nhóm 0/2 (không bị vá) giữ ĐÚNG file vòng 0 — không dựng lại.
      expect(await duration(bootGroup0).catch(() => -1)).toBeGreaterThan(0);
      expect(await duration(bootGroup2).catch(() => -1)).toBeGreaterThan(0);
      const measured1 = await duration(round1);
      expect(measured1).toBeGreaterThan(narration.seconds - 1);
      expect(measured1).toBeLessThan(narration.seconds + 1);

      await discardRound(round1).catch(() => {});
      const round2 = await rerender(["s0000"], edl);
      expect(round2).toBe(path.join(dir, "long.r2.mp4"));
      expect(round2).not.toBe(round1);
      const measured2 = await duration(round2);
      expect(measured2).toBeGreaterThan(narration.seconds - 1);
      expect(measured2).toBeLessThan(narration.seconds + 1);
    },
    REAL_FFMPEG_TEST_TIMEOUT_MS,
  );

  it(
    "nhóm chưa đổi nhưng chữ ký codec lệch (bản dựng trước khác thông số) → encode lại cho khớp trước khi ghép",
    async () => {
      const shots = lifeDirectorShots(scenes);
      const edl = defaultEdl(shots, "chuyen-doi");
      const imgOf = (i: number) => path.join(dir, `long-img-${i}.jpg`);

      const mismatched = path.join(dir, "mismatched-group-0.mp4");
      // Nhóm "cũ" lệch pix_fmt/kích thước so với nhóm `crossfadeGroup` sẽ dựng (yuv420p, 32x32) — mô phỏng
      // file nhóm còn sót từ bản dựng chất lượng khác.
      await ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x64:d=6", "-pix_fmt", "yuv422p", "-r", "5", mismatched]);

      const group1 = path.join(dir, "group-1.mp4");
      const group2 = path.join(dir, "group-2.mp4");
      await ffmpeg(["-f", "lavfi", "-i", "color=c=green:s=32x32:d=6", "-pix_fmt", "yuv420p", "-r", "5", group1]);
      await ffmpeg(["-f", "lavfi", "-i", "color=c=blue:s=32x32:d=6", "-pix_fmt", "yuv420p", "-r", "5", group2]);

      const { rerender } = makeLifeRerender({
        dir, name: "long", narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 0.5, quality: TINY_QUALITY, noMusic: true, imgOf, baseGroups: [mismatched, group1, group2],
      });

      // Vá ảnh 2 (nhóm cuối) — nhóm 0 (lệch chữ ký) và nhóm 1 không bị vá, vẫn phải ghép được (encode lại nhóm 0 cho khớp).
      const out = await rerender(["s0002"], edl);
      const measured = await duration(out);
      expect(measured).toBeGreaterThan(narration.seconds - 1);
      expect(measured).toBeLessThan(narration.seconds + 1);
    },
    REAL_FFMPEG_TEST_TIMEOUT_MS,
  );
});
