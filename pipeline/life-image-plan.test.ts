import { execFile } from "node:child_process";
import { link, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lifePacingVersion, lifePlanTag } from "@/lib/story/life-director";
import { PLAN_CACHE_TAR, packPlanCache, unpackPlanCache } from "./release";

const run = promisify(execFile);
const IMAGE_COUNT = 3;
const editTag = "-6210f0c7-hook-77bea775898b";
const v1Plan = lifePlanTag({ version: 1, editTag });
const v2Plan = lifePlanTag({ version: 2, editTag });

let machineA: string;
let machineB: string;
const imageNames = Array.from({ length: IMAGE_COUNT }, (_, i) => `long-img-${i}.jpg`);
const imagesIn = async (dir: string) => (await readdir(dir)).filter((f) => /^long-img-\d+\.jpg$/.test(f));
const withImages = async (dir: string) => Promise.all(imageNames.map((f) => writeFile(path.join(dir, f), "x")));
const noLog = () => undefined;

beforeEach(async () => {
  machineA = await mkdtemp(path.join(os.tmpdir(), "plan-a-"));
  machineB = await mkdtemp(path.join(os.tmpdir(), "plan-b-"));
});
afterEach(async () => {
  await Promise.all([machineA, machineB].map((d) => rm(d, { recursive: true, force: true })));
});

/** Máy A đã dựng: ảnh + nhãn kế hoạch + file đạo diễn/câu mở đầu; đóng gói rồi chép tar sang máy B (chỉ có ảnh, như `restoreImages` trước đây). */
async function ship(plan: string) {
  const { matchImagesToPlan } = await import("./render");
  await writeFile(path.join(machineA, "long-plan.tag"), plan);
  await withImages(machineA);
  await matchImagesToPlan(machineA, plan, noLog);
  expect(await imagesIn(machineA)).toEqual(imageNames);
  await writeFile(path.join(machineA, "content.tag"), editTag.slice(0, 9));
  await writeFile(path.join(machineA, `life-director${editTag}.json`), '{"scenes":[]}');
  await writeFile(path.join(machineA, "hook-line-abc123.json"), '"mở đầu"');
  await writeFile(path.join(machineA, "tts-0.wav"), "đắt tiền, đã có tts-cache.tar riêng");
  const tar = await packPlanCache(machineA);
  expect(tar).toBe(path.join(machineA, PLAN_CACHE_TAR));
  await withImages(machineB);
  await writeFile(path.join(machineB, PLAN_CACHE_TAR), await readFile(tar!));
  return { matchImagesToPlan };
}

describe("K1 — khôi phục kế hoạch cùng ảnh (VIEW-ENGINE-2 AC-1/AC-2)", () => {
  it("AC-1: máy mới chỉ có ảnh + gói kế hoạch, cùng kế hoạch → giữ đủ ảnh, không vẽ lại", async () => {
    const { matchImagesToPlan } = await ship(v1Plan);
    expect(await unpackPlanCache(machineB)).toBeGreaterThan(0);
    await matchImagesToPlan(machineB, v1Plan, noLog);
    expect(await imagesIn(machineB)).toEqual(imageNames);
  });

  it("gói kế hoạch khôi phục đủ nhãn + file đạo diễn + câu mở đầu, không kéo giọng đọc", async () => {
    await ship(v1Plan);
    await unpackPlanCache(machineB);
    const names = await readdir(machineB);
    expect(names).toEqual(expect.arrayContaining(["long-plan.tag", "content.tag", `life-director${editTag}.json`, "hook-line-abc123.json"]));
    expect(names).not.toContain("tts-0.wav");
    expect(await readFile(path.join(machineB, "long-plan.tag"), "utf8")).toBe(v1Plan);
  });

  it("AC-2: kế hoạch đổi thật (tag khác) thì vẫn xoá ảnh cũ để vẽ lại", async () => {
    const { matchImagesToPlan } = await ship(v1Plan);
    await unpackPlanCache(machineB);
    const logs: string[] = [];
    await matchImagesToPlan(machineB, v2Plan, (msg) => logs.push(msg));
    expect(await imagesIn(machineB)).toEqual([]);
    expect(logs.join(" ")).toContain("Đổi cách chia cảnh");
  });

  it("không có gói (video cũ trên release) → hành vi như hiện nay: không lỗi, trả 0", async () => {
    await withImages(machineB);
    expect(await unpackPlanCache(machineB)).toBe(0);
    expect(await packPlanCache(machineB)).toBeNull();
  });

  it("khôi phục GHI ĐÈ nhãn local cũ (máy không có ảnh → file kế hoạch local là rác của truyện khác)", async () => {
    await ship(v1Plan);
    await writeFile(path.join(machineB, "long-plan.tag"), v2Plan);
    await unpackPlanCache(machineB);
    expect(await readFile(path.join(machineB, "long-plan.tag"), "utf8")).toBe(v1Plan);
  });

  it("gói kế hoạch mang cả long-scenes-*.json (nhánh chia đều khi đạo diễn lỗi)", async () => {
    await writeFile(path.join(machineA, "long-scenes-50-abc.json"), "[]");
    await writeFile(path.join(machineA, "long-plan.tag"), v1Plan);
    await packPlanCache(machineA);
    await writeFile(path.join(machineB, PLAN_CACHE_TAR), await readFile(path.join(machineA, PLAN_CACHE_TAR)));
    await unpackPlanCache(machineB);
    expect(await readdir(machineB)).toContain("long-scenes-50-abc.json");
  });

  it("matchImagesToPlan báo có đổi kế hoạch hay không", async () => {
    const { matchImagesToPlan } = await import("./render");
    await writeFile(path.join(machineA, "long-plan.tag"), v1Plan);
    expect(await matchImagesToPlan(machineA, v1Plan, noLog)).toBe(false);
    expect(await matchImagesToPlan(machineA, v2Plan, noLog)).toBe(true);
  });
});

describe("giải nén gói kế hoạch an toàn", () => {
  it("bỏ đường dẫn tuyệt đối / `..` / thư mục con, chỉ lấy file phẳng đúng loại kế hoạch", async () => {
    const sandbox = await mkdtemp(path.join(os.tmpdir(), "plan-evil-"));
    const source = path.join(sandbox, "src");
    const target = path.join(sandbox, "dest");
    await Promise.all([mkdir(path.join(source, "sub"), { recursive: true }), mkdir(target)]);
    await Promise.all([
      writeFile(path.join(sandbox, "escape.txt"), "thoát"),
      writeFile(path.join(source, "long-plan.tag"), v1Plan),
      writeFile(path.join(source, "sub", "life-director-x.json"), "{}"),
      writeFile(path.join(source, "other.sh"), "echo"),
    ]);
    await run("tar", ["-cPf", path.join("..", "evil.tar"), "long-plan.tag", path.join("..", "escape.txt"), "sub/life-director-x.json", "other.sh"], { cwd: source });
    await writeFile(path.join(target, PLAN_CACHE_TAR), await readFile(path.join(sandbox, "evil.tar")));
    await rm(path.join(sandbox, "escape.txt"));
    expect(await unpackPlanCache(target)).toBe(1);
    expect((await readdir(target)).sort()).toEqual([PLAN_CACHE_TAR, "long-plan.tag"].sort());
    expect(await readdir(sandbox)).not.toContain("escape.txt");
    await rm(sandbox, { recursive: true, force: true });
  });
});

describe("giải nén gói kế hoạch — chỉ file thường", () => {
  it("member là hardlink/symlink tên đúng loại kế hoạch bị bỏ (không ghi xuyên ra ngoài thư mục)", async () => {
    const sandbox = await mkdtemp(path.join(os.tmpdir(), "plan-link-"));
    const source = path.join(sandbox, "src");
    const target = path.join(sandbox, "dest");
    await Promise.all([mkdir(source), mkdir(target)]);
    await writeFile(path.join(source, "long-plan.tag"), v1Plan);
    await link(path.join(source, "long-plan.tag"), path.join(source, "life-director-link.json"));
    const linked = ["long-plan.tag", "life-director-link.json"];
    await symlink(path.join(sandbox, "outside.txt"), path.join(source, "hook-line-sym.json")).then(() => linked.push("hook-line-sym.json"), () => undefined);
    await run("tar", ["-cf", path.join("..", "links.tar"), ...linked], { cwd: source });
    await writeFile(path.join(target, PLAN_CACHE_TAR), await readFile(path.join(sandbox, "links.tar")));
    expect(await unpackPlanCache(target)).toBe(1);
    expect((await readdir(target)).sort()).toEqual([PLAN_CACHE_TAR, "long-plan.tag"].sort());
    await rm(sandbox, { recursive: true, force: true });
  });
});

describe("AC-5 — video đang dựng dở không đổi nhịp", () => {
  it("thư mục có tag kiểu cũ + ảnh: chọn v1, tag kế hoạch v1 → giữ đủ ảnh", async () => {
    const { matchImagesToPlan } = await import("./render");
    await writeFile(path.join(machineA, "long-plan.tag"), v1Plan);
    await withImages(machineA);
    const previousTag = await readFile(path.join(machineA, "long-plan.tag"), "utf8");
    const version = lifePacingVersion({ previousTag, legacyTag: v1Plan, hasImages: (await imagesIn(machineA)).length > 0 });
    expect(version).toBe(1);
    await matchImagesToPlan(machineA, lifePlanTag({ version, editTag }), noLog);
    expect(await imagesIn(machineA)).toEqual(imageNames);
  });

  it("video mới (chưa tag, chưa ảnh): chọn v2 và tag v2", async () => {
    const version = lifePacingVersion({ previousTag: null, legacyTag: v1Plan, hasImages: false });
    expect(lifePlanTag({ version, editTag })).toBe(v2Plan);
  });
});
