import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { fixturePlaybook } from "../tests/fixtures/life-meta-playbook";

it("phát hiện tên kênh nguyên văn và đoạn đầu tiêu đề dưới 40 ký tự trong file tracked", () => {
  const cwd = mkdtempSync(join(tmpdir(), "rival-leak-test-"));
  try {
    const channel = "Radio Mái Ngói Mẫu";
    const opening = "Tờ giấy gấp sau tấm lịch";
    const title = opening + " được tìm thấy vào buổi sáng hôm sau";
    const examples = [{ channel, title, description: "" }, ...fixturePlaybook.examples];
    const pack = join(cwd, "playbook.json");
    const prompts = join(cwd, "prompts.json");
    writeFileSync(pack, JSON.stringify({ ...fixturePlaybook, examples }));
    writeFileSync(prompts, JSON.stringify({ sample: { list: ["Unrelated synthetic prompt"] } }));
    writeFileSync(join(cwd, "channel.txt"), channel);
    writeFileSync(join(cwd, "title.txt"), opening);
    writeFileSync(join(cwd, "clean.txt"), "Mái Ngói");
    execFileSync("git", ["init", "-q"], { cwd });
    execFileSync("git", ["add", "channel.txt", "title.txt", "clean.txt"], { cwd });

    const scan = spawnSync(process.execPath, [resolve("node_modules/tsx/dist/cli.mjs"), "--tsconfig", resolve("tsconfig.json"), resolve("scripts/prompts-leak-check.ts")], {
      cwd, encoding: "utf8", env: { ...process.env, BI_PROMPTS_FILE: prompts, BI_LIFE_META_PLAYBOOK_FILE: pack },
    });
    expect(scan.status, scan.stderr).toBe(1);
    expect(scan.stdout).toContain("2 file rò");
    expect(scan.stdout).toContain("RÒ: channel.txt");
    expect(scan.stdout).toContain("RÒ: title.txt");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
