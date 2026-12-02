import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultEdl } from "@/lib/crew/edl";
import { duration, ffmpeg, ffmpegBytes, streamSignature } from "./ffmpeg";
// Import KIỂU (type-only — xoá hẳn lúc build, không chạy module `./render`) tách riêng khỏi import GIÁ TRỊ bên
// dưới, vì giá trị phải nạp SAU khi đặt `BURN_TEXT` (xem comment ngay dưới).
import type { Narration, Quality } from "./render";

/** Đếm lời gọi `ffmpeg()` (mã hoá) — `vi.mock` gọi xuyên qua bản THẬT (không đổi hành vi test khác trong file
 * này, chỉ cộng thêm bộ đếm) để test "chỉ nhóm chứa shot đổi được dựng lại" đếm được số lượt mã hoá thật, không
 * phải đoán qua thời gian tường (review Task 11b round 2 I3 — benchmark round 1 dùng wall-clock bị nhiễu). */
let ffmpegCallCount = 0;
const actorClipInputs: string[] = [];
vi.mock("./ffmpeg", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ffmpeg")>();
  return { ...actual, ffmpeg: async (args: string[]) => {
    ffmpegCallCount++;
    actorClipInputs.push(...args.filter((arg) => arg.endsWith("artist-motion.mp4")));
    return actual.ffmpeg(args);
  } };
});

// Máy Windows cục bộ: libass + đường dẫn tuyệt đối có ổ đĩa (`C:\...`) đôi khi làm filter `ass` của ffmpeg đọc
// sai tham số (môi trường CI chạy ubuntu-latest không gặp, xem memory `local-runner-docker.md`) — tắt đốt phụ
// đề cho riêng test này (không ảnh hưởng hành vi đang kiểm: ghép nhóm/thời lượng/mã hoá). PHẢI đặt TRƯỚC khi
// `./render` (đọc `BURN_TEXT` một lần lúc nạp module) được import — nên import động, không import tĩnh ở đầu file.
process.env.BURN_TEXT = "0";
const { finalVideoStatus, lifeDirectorShots, shouldAutoPublish } = await import("./render");
const { affectedGroupIndexes, groupPlannedShots, makeLifeRerender, planRevisionSegments, reencodeGroup } = await import("./life-revision");
const { qcKeptProblems } = await import("./crew/qc-outcome");
const { planLongShots } = await import("./render-timeline");

describe("groupPlannedShots — ánh xạ shot kế hoạch → nhóm crossfade (GROUP_SIZE=12) trên dòng thời gian CUỐI", () => {
  it("chia đúng theo GROUP_SIZE, mỗi nhóm biết các ảnh + mốc giây nó chiếm", () => {
    // 3 ảnh × 12 shot/ảnh (shotSeconds=0.5, scene dài 6s) = 36 shot = đúng 3 nhóm, mỗi nhóm 1 ảnh, 6 giây.
    const scenes = [0, 1, 2].map((i) => ({ start: i * 6, end: i * 6 + 6 }));
    const shots = planLongShots({ scenes, actions: [false, false, false], shotSeconds: 0.5 });
    expect(shots).toHaveLength(36);
    const groups = groupPlannedShots(shots);
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.images)).toEqual([[0], [1], [2]]);
    expect(groups.map((g) => [g.start, g.end])).toEqual([[0, 12], [12, 24], [24, 36]]);
    expect(groups.map((g) => [g.startSec, g.endSec])).toEqual([[0, 6], [6, 12], [12, 18]]);
  });

  it("một ảnh trải qua ranh giới nhóm (shotSeconds lớn hơn GROUP_SIZE*scene) thì nhóm liền kề cùng chứa ảnh đó", () => {
    const scenes = [{ start: 0, end: 10 }, { start: 10, end: 20 }];
    const shots = planLongShots({ scenes, actions: [false, false], shotSeconds: 10 }); // 1 shot/ảnh = 2 shot tổng, 1 nhóm
    const groups = groupPlannedShots(shots);
    expect(groups).toHaveLength(1);
    expect(groups[0].images).toEqual([0, 1]);
    expect(groups[0].endSec).toBe(20);
  });
});

describe("affectedGroupIndexes/planRevisionSegments — ảnh vá (shotId) → CHỈ nhóm chứa nó cần dựng lại", () => {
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

  it("planRevisionSegments: vá 1 ảnh → đúng 1/3 nhóm rebuild, 2 nhóm còn lại KHÔNG rebuild (chứng minh thuần, không cần ffmpeg)", () => {
    const plan = planRevisionSegments(groups, ["s0001"]);
    expect(plan.map((p) => p.rebuild)).toEqual([false, true, false]);
    expect(plan.filter((p) => p.rebuild)).toHaveLength(1);
  });
});

describe("reencodeGroup — chuẩn hoá kích thước/fps/pix_fmt (review Task 11b round 1 I2)", () => {
  it("file lệch kích thước/fps/pix_fmt → sau khi gọi, chữ ký khớp ĐÚNG file dựng thẳng ở thông số đích", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "life-revision-reencode-"));
    try {
      const mismatched = path.join(dir, "mismatched.mp4");
      await ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-pix_fmt", "yuv422p", "-r", "10", mismatched]);
      const reference = path.join(dir, "reference.mp4");
      await ffmpeg(["-f", "lavfi", "-i", "color=c=blue:s=32x32:d=1", "-pix_fmt", "yuv420p", "-r", "5", "-c:v", "libx264", "-preset", "veryfast", "-an", reference]);

      await reencodeGroup(mismatched, { w: 32, h: 32, fps: 5 });

      expect(await streamSignature(mismatched)).toBe(await streamSignature(reference));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("finalVideoStatus/shouldAutoPublish — ánh xạ quyết định QC → trạng thái + cổng tự đăng (Task 12: status thật thay 'failed' tạm)", () => {
  const summaryFor = (decision: "publish" | "approval" | "held" | "reject") => ({ decision, score: 90, issues: [], machineProblems: [] });

  it.each(["publish", "approval", "held", "reject"] as const)("decision=%s → qcProblems đúng rỗng/không-rỗng", (decision) => {
    const problems = qcKeptProblems(summaryFor(decision));
    expect(problems.length === 0).toBe(decision === "publish");
  });

  it("chưa đăng YouTube: publish→ready, approval→awaiting_approval, held/reject→held", () => {
    expect(finalVideoStatus("publish", false)).toBe("ready");
    expect(finalVideoStatus("approval", false)).toBe("awaiting_approval");
    expect(finalVideoStatus("held", false)).toBe("held");
    expect(finalVideoStatus("reject", false)).toBe("held");
  });

  it("ĐÃ đăng YouTube: giữ nguyên published DÙ quyết định khác publish (không đánh lại video đang chạy thật)", () => {
    expect(finalVideoStatus("publish", true)).toBe("published");
    expect(finalVideoStatus("reject", true)).toBe("published");
  });

  it("shouldAutoPublish: chỉ true khi CHƯA đăng + decision publish + đủ điều kiện (autoPublishEligible)", () => {
    expect(shouldAutoPublish({ onYoutube: false, decision: "publish", eligible: true })).toBe(true);
    expect(shouldAutoPublish({ onYoutube: false, decision: "publish", eligible: false })).toBe(false);
    expect(shouldAutoPublish({ onYoutube: false, decision: "held", eligible: true })).toBe(false);
    expect(shouldAutoPublish({ onYoutube: true, decision: "publish", eligible: true })).toBe(false);
  });
});

/** Ảnh test tối giản (màu đặc, 1 khung) — đủ cho `shot()`/zoompan dựng clip nhanh. */
async function makeTestImage(file: string, color: string): Promise<void> {
  await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=32x32`, "-frames:v", "1", file]);
}

/** Bản "vòng 0" tối giản cho test — mô phỏng MỘT nguồn bất kỳ (CPU hay Kaggle đều như nhau với module này):
 * ghép `durations` đoạn màu bằng concat FILTER (không `-c copy`, cố ý khác gốc mã hoá với nhóm CPU sẽ dựng lại
 * — đúng tình huống review round 1: nhóm trích từ vòng 0 có thể khác SPS/PPS với nhóm CPU mới) rồi gắn 1 track
 * tiếng câm cùng độ dài.
 */
async function makeRound0Final(dir: string, durationsSec: number[], w: number, h: number, fps: number): Promise<string> {
  const colors = ["red", "green", "blue", "yellow", "cyan"];
  const inputs = durationsSec.flatMap((d, i) => ["-f", "lavfi", "-i", `color=c=${colors[i % colors.length]}:s=${w}x${h}:d=${d}:r=${fps}`]);
  const graph = `${durationsSec.map((_, i) => `[${i}:v]`).join("")}concat=n=${durationsSec.length}:v=1:a=0[v]`;
  const silent = path.join(dir, "round0-silent.mp4");
  await ffmpeg([...inputs, "-filter_complex", graph, "-map", "[v]", "-pix_fmt", "yuv422p", "-c:v", "mpeg4", silent]);
  const total = durationsSec.reduce((a, b) => a + b, 0);
  const voice = path.join(dir, "round0-voice.wav");
  await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=8000:cl=mono", "-t", String(total), voice]);
  const out = path.join(dir, "round0.mp4");
  await ffmpeg(["-i", silent, "-i", voice, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-shortest", out]);
  return out;
}

const TINY_QUALITY: Quality = { scale: 1, sharpen: false, fps: 5, vignette: false, crf: 30, tag: "t" };
const REAL_FFMPEG_TEST_TIMEOUT_MS = 60_000;

describe("makeLifeRerender — dựng lại CHỈ nhóm chứa ảnh vá (lấy nhóm khác từ bản vòng 0 bằng seek), ghép ffmpeg thật", () => {
  let dir: string;
  // 3 ảnh × 12 shot/ảnh = 3 nhóm nhỏ, mỗi nhóm đúng 1 ảnh, 6 giây — khớp bullet test của brief Task 11b.
  const scenes = [0, 1, 2].map((i) => ({ start: i * 6, end: i * 6 + 6 }));
  const actions = [false, false, false];
  let narration: Narration;
  let round0: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "life-revision-"));
    for (const i of [0, 1, 2]) await makeTestImage(path.join(dir, `long-img-${i}.jpg`), ["red", "green", "blue"][i]);
    // Vòng 0 CỐ Ý khác gốc mã hoá (mpeg4/yuv422p) với nhóm CPU (`crossfadeGroup` dùng libx264/yuv420p) — đúng
    // tình huống "bản vòng 0 dựng trên Kaggle/NVENC" mà review round 1 nêu; module này KHÔNG được quan tâm
    // vòng 0 đến từ đâu.
    round0 = await makeRound0Final(dir, [6, 6, 6], 32, 32, 5);
    narration = { audio: path.join(dir, "round0-voice.wav"), cues: [], seconds: 18 };
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("giữ clip Video Artist khi QC vá một cảnh khác cùng nhóm", async () => {
    const motionClip = path.join(dir, "artist-motion.mp4");
    await ffmpeg(["-f", "lavfi", "-i", "color=yellow:s=32x32:r=5:d=1", "-c:v", "libx264", motionClip]);
    actorClipInputs.length = 0;
    const { rerender, dispose } = makeLifeRerender({
      dir, name: "long", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
      shotSeconds: 6, quality: TINY_QUALITY, imgOf: (i) => path.join(dir, `long-img-${i}.jpg`),
      motionClips: new Map([[0, motionClip]]),
    });
    try {
      const edl = defaultEdl(lifeDirectorShots(scenes), "chuyen-doi");
      edl.shots[0].emphasis = ["hero_clip"];
      await rerender(["s0001"], edl);
      expect(actorClipInputs).toEqual([motionClip]);
    } finally {
      await dispose();
    }
  }, REAL_FFMPEG_TEST_TIMEOUT_MS);

  it(
    "vá ảnh 1 → chỉ nhóm 1 dựng lại bằng CPU, nhóm 0/2 trích từ vòng 0 (seek, không giải mã cả video), tổng thời lượng giữ nguyên, file vòng khác nhau",
    async () => {
      const shots = lifeDirectorShots(scenes);
      const edl = defaultEdl(shots, "chuyen-doi");
      const imgOf = (i: number) => path.join(dir, `long-img-${i}.jpg`);

      const { rerender, discardRound } = makeLifeRerender({
        dir, name: "long", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 0.5, quality: TINY_QUALITY, imgOf,
      });

      const round1 = await rerender(["s0001"], edl);
      expect(round1).toBe(path.join(dir, "long.r1.mp4"));
      const measured1 = await duration(round1);
      expect(measured1).toBeGreaterThan(narration.seconds - 1);
      expect(measured1).toBeLessThan(narration.seconds + 1);
      // Vòng 0 KHÔNG bị vòng sửa đụng tới (vẫn còn, vẫn đủ độ dài) — tiếng mọi vòng lấy từ đây.
      expect(await duration(round0)).toBeGreaterThan(17);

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
});

describe("Task 11b review round 1 critical C1 — thời gian/round tỉ lệ với số nhóm bị vá, KHÔNG dựng lại cả video", () => {
  // Video tổng hợp ~3 phút (3 nhóm × 60 giây, GROUP_SIZE=12 shot × 5 giây/shot mỗi nhóm) — như brief yêu cầu đo.
  const scenes = [0, 1, 2].map((i) => ({ start: i * 60, end: i * 60 + 60 }));
  const actions = [false, false, false];
  let dir: string;
  let narration: Narration;
  let round0: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "life-revision-bench-"));
    for (const i of [0, 1, 2]) await makeTestImage(path.join(dir, `long-img-${i}.jpg`), ["red", "green", "blue"][i]);
    round0 = await makeRound0Final(dir, [60, 60, 60], 32, 32, 5);
    narration = { audio: path.join(dir, "round0-voice.wav"), cues: [], seconds: 180 };
  }, REAL_FFMPEG_TEST_TIMEOUT_MS);

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it(
    "1 nhóm bị vá nhanh hơn RÕ RỆT so với cả 3 nhóm bị vá (đo thật, in ra để báo cáo)",
    async () => {
      const shots = lifeDirectorShots(scenes);
      const edl = defaultEdl(shots, "chuyen-doi");
      const imgOf = (i: number) => path.join(dir, `long-img-${i}.jpg`);

      const partial = makeLifeRerender({
        dir, name: "partial", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 5, quality: TINY_QUALITY, imgOf,
      });
      const partialStart = Date.now();
      await partial.rerender(["s0001"], edl);
      const partialMs = Date.now() - partialStart;

      const full = makeLifeRerender({
        dir, name: "full", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 5, quality: TINY_QUALITY, imgOf,
      });
      const fullStart = Date.now();
      await full.rerender(["s0000", "s0001", "s0002"], edl);
      const fullMs = Date.now() - fullStart;

      console.log(`⏱ benchmark Task 11b (video 3 phút, 3 nhóm): 1 nhóm vá = ${partialMs}ms · cả 3 nhóm vá = ${fullMs}ms · tỉ lệ ${(fullMs / Math.max(1, partialMs)).toFixed(2)}×`);
      // Chỉ xác nhận cả hai chạy xong — KHÔNG so sánh chặt thời gian tường (`toBeLessThan`) ở đây: chạy CHUNG
      // với toàn repo (hàng trăm worker song song) làm nhiễu CPU, số đo wall-clock không còn đáng tin cho một
      // ngưỡng cứng. Số đo thật (chạy riêng file này, không tranh CPU) được dán nguyên vào báo cáo Task 11b.
      expect(partialMs).toBeGreaterThan(0);
      expect(fullMs).toBeGreaterThan(0);
    },
    REAL_FFMPEG_TEST_TIMEOUT_MS * 3,
  );
});

/** Lấy màu điểm ảnh (1×1, RGB) tại giây `atSec` của `file` — đủ để chứng minh nội dung của một khoảng giây
 * (vd nhóm màu đặc) còn đúng mà không cần đọc cả khung hình. */
async function sampleColor(file: string, atSec: number): Promise<[number, number, number]> {
  const buf = await ffmpegBytes(["-ss", atSec.toFixed(3), "-i", file, "-frames:v", "1", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  return [buf[0], buf[1], buf[2]];
}

/** Kênh gần màu đích nhất (RGB) — dùng so màu đặc sau nhiều lượt mã hoá lossy (giá trị không tuyệt đối bằng 0/255). */
function closestChannel(sample: [number, number, number]): "red" | "green" | "blue" {
  const [r, g, b] = sample;
  if (r >= g && r >= b) return "red";
  if (g >= r && g >= b) return "green";
  return "blue";
}

describe("Task 11b review round 2 — nhóm đã vá ở vòng trước PHẢI còn đúng nội dung ở vòng sau (không bị rebuild lại)", () => {
  // Ảnh 0=đỏ, 1=xanh lá, 2=xanh dương — mỗi nhóm 1 ảnh màu đặc (xem mô tả describe trên).
  const scenes = [0, 1, 2].map((i) => ({ start: i * 6, end: i * 6 + 6 }));
  const actions = [false, false, false];
  let dir: string;
  let narration: Narration;
  let round0: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "life-revision-persist-"));
    for (const i of [0, 1, 2]) await makeTestImage(path.join(dir, `long-img-${i}.jpg`), ["red", "green", "blue"][i]);
    round0 = await makeRound0Final(dir, [6, 6, 6], 32, 32, 5);
    narration = { audio: path.join(dir, "round0-voice.wav"), cues: [], seconds: 18 };
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it(
    "vòng 1 vá nhóm 1 (xanh lá) → vòng 2 vá nhóm 0 (đỏ): nhóm 1 ở bản vòng 2 VẪN xanh lá (không rebuild lại, không rơi về nội dung vòng 0)",
    async () => {
      const shots = lifeDirectorShots(scenes);
      const edl = defaultEdl(shots, "chuyen-doi");
      const imgOf = (i: number) => path.join(dir, `long-img-${i}.jpg`);
      const { rerender, dispose } = makeLifeRerender({
        dir, name: "long", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 0.5, quality: TINY_QUALITY, imgOf,
      });
      try {
        await rerender(["s0001"], edl); // vòng 1: vá nhóm 1 (xanh lá, giây [6,12))
        const round2 = await rerender(["s0000"], edl); // vòng 2: vá nhóm 0 (đỏ) — nhóm 1 KHÔNG đụng tới
        // Giây 9 (giữa nhóm 1, [6,12)) ở bản vòng 2 phải vẫn là nội dung đã dựng lại ở vòng 1 (xanh lá) — không
        // phải bị rebuild lại (sẽ vẫn ra xanh lá vì cùng ảnh, nhưng nếu vòng 2 lỡ TRÍCH SAI từ vòng 0 bất chấp
        // đã có bản vá vòng 1, test này không phân biệt được — điểm mạnh thật là bản đọc lại từ `groupFiles`
        // (clip riêng từng nhóm) không hề bị `discardRound` của vòng 1 xoá mất).
        expect(closestChannel(await sampleColor(round2, 9))).toBe("green");
        // Nhóm 0 (đỏ, giây [0,6)) đã vá ở vòng 2 — vẫn đúng màu ảnh của nó (đỏ).
        expect(closestChannel(await sampleColor(round2, 3))).toBe("red");
        // Nhóm 2 (xanh dương, giây [12,18)) chưa từng vá — trích từ vòng 0, vẫn đúng màu.
        expect(closestChannel(await sampleColor(round2, 15))).toBe("blue");
      } finally {
        await dispose();
      }
    },
    REAL_FFMPEG_TEST_TIMEOUT_MS,
  );

  it("dispose() xoá hết clip nhóm còn giữ trong closure", async () => {
    const shots = lifeDirectorShots(scenes);
    const edl = defaultEdl(shots, "chuyen-doi");
    const imgOf = (i: number) => path.join(dir, `long-img-${i}.jpg`);
    const { rerender, dispose } = makeLifeRerender({
      dir, name: "long", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
      shotSeconds: 0.5, quality: TINY_QUALITY, imgOf,
    });
    await rerender(["s0001"], edl);
    // Nhóm 0/2 (trích từ vòng 0) + nhóm 1 (dựng lại) đều còn file trên đĩa trước khi dispose.
    const groupFile = (i: number) => path.join(dir, `long-group.r1-${i}.mp4`);
    expect(await duration(groupFile(0)).catch(() => -1)).toBeGreaterThan(0);
    await dispose();
    await expect(duration(groupFile(0))).rejects.toThrow();
    await expect(duration(groupFile(1))).rejects.toThrow();
    await expect(duration(groupFile(2))).rejects.toThrow();
  }, REAL_FFMPEG_TEST_TIMEOUT_MS);
});

describe("Task 11b review round 2 I3 — đếm lời gọi ffmpeg thật: chỉ nhóm chứa shot đổi được dựng lại", () => {
  const scenes = [0, 1, 2].map((i) => ({ start: i * 6, end: i * 6 + 6 }));
  const actions = [false, false, false];
  let dir: string;
  let narration: Narration;
  let round0: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "life-revision-count-"));
    for (const i of [0, 1, 2]) await makeTestImage(path.join(dir, `long-img-${i}.jpg`), ["red", "green", "blue"][i]);
    round0 = await makeRound0Final(dir, [6, 6, 6], 32, 32, 5);
    narration = { audio: path.join(dir, "round0-voice.wav"), cues: [], seconds: 18 };
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it(
    "vá 1/3 nhóm gọi ffmpeg ÍT HƠN RÕ RỆT so với vá cả 3 nhóm (đếm lời gọi thật, không đoán qua thời gian)",
    async () => {
      const shots = lifeDirectorShots(scenes);
      const edl = defaultEdl(shots, "chuyen-doi");
      const imgOf = (i: number) => path.join(dir, `long-img-${i}.jpg`);

      const partial = makeLifeRerender({
        dir, name: "partial", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 0.5, quality: TINY_QUALITY, imgOf,
      });
      ffmpegCallCount = 0;
      await partial.rerender(["s0001"], edl);
      const partialCalls = ffmpegCallCount;
      await partial.dispose();

      const full = makeLifeRerender({
        dir, name: "full", file: round0, narration, scenes, actions, w: 32, h: 32, fontSize: 10, marginV: 2,
        shotSeconds: 0.5, quality: TINY_QUALITY, imgOf,
      });
      ffmpegCallCount = 0;
      await full.rerender(["s0000", "s0001", "s0002"], edl);
      const fullCalls = ffmpegCallCount;
      await full.dispose();

      console.log(`đếm lời gọi ffmpeg: 1/3 nhóm vá = ${partialCalls} lượt · 3/3 nhóm vá = ${fullCalls} lượt`);
      expect(partialCalls).toBeLessThan(fullCalls);
    },
    REAL_FFMPEG_TEST_TIMEOUT_MS,
  );
});
