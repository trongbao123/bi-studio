import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import { EDITION_RENDER_MS } from "@/lib/football/constants/edition.constant";
import { footballSlot, latestFootballStart } from "@/lib/football/edition";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DATE = "2026-12-23";
const run = promisify(execFile);
const NEWS = [FootballEdition.MORNING, FootballEdition.EVENING];

let workflow = "";
let windowScript = "";
let binaries = "";

const vietnamClock = (instant: Date) => new Date(instant.getTime() + 7 * HOUR).toISOString().slice(11, 16).replace(":", "");

const manualRun = ({ minutesAgo, status = "queued" }: { minutesAgo: number; status?: string }) => ({
  displayTitle: "football-manual", status, createdAt: new Date(Date.now() - minutesAgo * MINUTE).toISOString().replace(/\.\d{3}/, ""),
});

const gate = async ({ now, manual = "", runs = [] }: { now: string; manual?: string; runs?: object[] }) => {
  const output = path.join(binaries, `output-${Math.random().toString(36).slice(2)}`);
  await writeFile(output, "");
  const listed = JSON.stringify(runs);
  const env = { NODE_ENV: "test" as const, PATH: `${binaries}:/usr/bin:/bin`, NOW_HHMM: now, MANUAL_SERIES: manual, RUNS: listed, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: "a/b" };
  await run("bash", ["-eo", "pipefail", "-c", windowScript], { env });

  return (await readFile(output, "utf8")).trim();
};

const section = (name: string) => (workflow.split(`\n  ${name}:\n`)[1] ?? "").split(/\n {2}\w+:\n/)[0];

beforeAll(async () => {
  workflow = await readFile(".github/workflows/football.yml", "utf8");
  const block = /- id: window\n[\s\S]*?run: \|\n((?: {10}.*\n|\n)+)/.exec(workflow)?.[1] ?? "exit 1";
  windowScript = block.replace(/^ {10}/gm, "");
  binaries = await mkdtemp(path.join(tmpdir(), "football-gate-"));
  const fakeGh = path.join(binaries, "gh");
  await writeFile(fakeGh, "#!/bin/sh\nwhile [ \"$1\" != \"-q\" ]; do shift; done\nprintf '%s' \"$RUNS\" | jq -r \"$2\"\n");
  await chmod(fakeGh, 0o755);
});

describe("football.yml: bước xem giờ", () => {
  it("cron cả ngày, ba nhịp mỗi giờ; không tự gọi nhịp kế", () => {
    const crons = [...workflow.matchAll(/cron: "([^"]+)"/g)].map(([, cron]) => cron);

    expect(crons).toEqual(["7,27,47 * * * *"]);
    expect(workflow).not.toMatch(/gh workflow run|dispatches/);
  });

  it.each(NEWS)("khung %s: mở từ mốc khung tới hạn bắt đầu muộn nhất", async (edition) => {
    const slot = footballSlot({ date: DATE, edition });
    const latest = latestFootballStart({ slot, scripted: true });
    for (const instant of [slot.startsAt, new Date(slot.startsAt.getTime() + HOUR), latest]) {
      await expect(gate({ now: vietnamClock(instant) })).resolves.toContain("open=true");
    }

    await expect(gate({ now: vietnamClock(new Date(slot.startsAt.getTime() - MINUTE)) })).resolves.toContain("open=false");
  });

  it.each(NEWS)("khung %s: mở để dọn sau hạn dựng, nhắc trước hạn đăng và gỡ sau hạn đăng", async (edition) => {
    const slot = footballSlot({ date: DATE, edition });
    const moments = [slot.buildBy, new Date(slot.publishBy.getTime() - HOUR), slot.publishBy];
    for (const instant of moments) {
      for (const offset of [0, 30, 55]) {
        await expect(gate({ now: vietnamClock(new Date(instant.getTime() + offset * MINUTE)) })).resolves.toContain("open=true");
      }
    }
  });

  it.each(["0130", "0300", "0559", "1330", "1430", "1730", "2300"])("%s giờ VN không có việc thì đóng", async (now) => {
    await expect(gate({ now })).resolves.toContain("open=false");
  });

  it("P3 nhịp tự động nhường lượt chạy tay dưới 60 phút chưa xong, vẫn mở để dọn và báo", async () => {
    await expect(gate({ now: "0300", manual: "2" })).resolves.toBe("open=true\nyield=false");
    await expect(gate({ now: "0700", runs: [manualRun({ minutesAgo: 5 })] })).resolves.toBe("open=true\nyield=true");
    await expect(gate({ now: "0700", runs: [manualRun({ minutesAgo: 61 })] })).resolves.toBe("open=true\nyield=false");
    await expect(gate({ now: "0700", runs: [manualRun({ minutesAgo: 5, status: "completed" })] })).resolves.toBe("open=true\nyield=false");
    await expect(gate({ now: "0700", manual: "2", runs: [manualRun({ minutesAgo: 5 })] })).resolves.toBe("open=true\nyield=false");
    expect(workflow).toMatch(/\(steps\.window\.outputs\.yield != 'true' && steps\.due\.outputs\.series\) \|\| '\[\]'/);
    expect(section("check")).toMatch(/- id: due\n {8}if: steps\.window\.outputs\.open == 'true' && !inputs\.series_id\n/);
  });

  it("chạy trước checkout và pnpm install; mọi bước sau đều chờ nó", () => {
    const check = section("check");

    expect(check.indexOf("id: window")).toBeGreaterThan(-1);
    expect(check.indexOf("id: window")).toBeLessThan(check.indexOf("actions/checkout"));
    const later = check.slice(check.indexOf("      - uses: actions/checkout")).split("\n").filter((line) => /^ {6}- /.test(line));
    expect(check.match(/steps\.window\.outputs\.open == 'true'/g)).toHaveLength(later.length);
  });
});

describe("football.yml: job dựng", () => {
  it("chạy tay và tự động chung một nhóm theo bộ, không huỷ job đang chạy", () => {
    expect(workflow).toMatch(/run-name: \$\{\{ inputs\.series_id && 'football-manual' \|\| 'football' \}\}/);
    expect(workflow).toMatch(/group: football-\$\{\{ matrix\.series_id \}\}/);
    expect(workflow).toMatch(/format\('\[\{0\}\]', inputs\.series_id\)/);
    expect(workflow).not.toMatch(/cancel-in-progress: true|:manual"\]/);
    const timeouts = [...workflow.matchAll(/timeout-minutes: (\d+)/g)].map(([, value]) => Number(value));
    expect(Math.max(...timeouts) * MINUTE).toBeGreaterThan(EDITION_RENDER_MS);
  });

  it("nhịp không có việc thoát trước khi cài VieNeu, Chrome, ffmpeg", () => {
    const check = workflow.split("\n  produce:\n")[0];

    expect(check).toContain("football-due.ts");
    expect(check).not.toMatch(/setup-vieneu|setup-ffmpeg|playwright|claude-code/);
    expect(section("produce")).toMatch(/needs: check/);
    for (const tool of ["setup-vieneu", "setup-ffmpeg", "playwright-core install chromium", "footballauto:"]) {
      expect(section("produce")).toContain(tool);
    }
  });

  it("cache cảnh: khôi phục đúng video đang dở, chỉ lưu khi còn dở, để GitHub tự hết hạn", () => {
    const produce = section("produce");

    expect(produce).toContain('football-due.ts pending "$SERIES_ARG"');
    expect(produce).toMatch(/restore-keys: football-\$\{\{ matrix\.series_id \}\}-video-\$\{\{ steps\.pending\.outputs\.video \}\}-/);
    expect(produce).toMatch(/if: steps\.pending\.outputs\.video != ''/);
    expect(produce).toMatch(/if: always\(\) && steps\.left\.outputs\.video != ''/);
    expect(produce).toMatch(/- id: left\n[^\n]*\n {8}run: pnpm exec tsx pipeline\/football-due\.ts pending "\$SERIES_ARG"\n/);
    expect(produce.match(/path: \.render\/football\n/g)).toHaveLength(2);
    expect(produce).not.toMatch(/path: \.render\n/);
    expect(produce).not.toContain("gh cache delete");
  });

  it("model và gói cài dùng đúng khoá cache của render.yml", async () => {
    const render = await readFile(".github/workflows/render.yml", "utf8");
    const keys = [...workflow.matchAll(/ {10}key: (.+)/g)].map(([, key]) => key).filter((key) => !key.startsWith("football-"));

    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(render).toContain(`key: ${key}`);
    }
  });

  it("P4 quyền tối thiểu: mặc định chỉ đọc; job dựng chỉ ghi release", () => {
    const permissions = /\npermissions:\n((?: {2}.+\n)+)/.exec(workflow)?.[1];

    expect(permissions?.trim()).toBe("contents: read");
    expect(section("check")).toMatch(/permissions:\n {6}actions: read\n {6}contents: read\n/);
    expect(section("produce")).toMatch(/permissions:\n {6}contents: write\n/);
    expect(workflow).not.toContain("actions: write");
  });
});
