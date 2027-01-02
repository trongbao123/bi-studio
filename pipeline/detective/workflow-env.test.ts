import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const noticeNames = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
const workflow = (name: string) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const jobOf = ({ source, job }: { source: string; job: string }) => source.split(`\n  ${job}:\n`)[1]?.split(/\n {2}[a-z][a-z-]*:\n/)[0] ?? "";
const namesMissingFrom = (block: string) => noticeNames.filter((name) => !block.includes(`${name}: \${{ secrets.${name} }}`));

describe("biến môi trường để nhắn chủ kênh", () => {
  const detective = workflow("detective.yml");

  it("bộ biến dùng chung của job dựng có Telegram và Web Push", () => {
    const shared = jobOf({ source: detective, job: "ke-hoach" });

    expect(namesMissingFrom(shared)).toEqual([]);
  });

  it("job báo hỏng có Telegram và Web Push", () => {
    const failure = jobOf({ source: detective, job: "bao-hong" });

    expect(namesMissingFrom(failure)).toEqual([]);
  });

  it("khâu soát bìa chạy theo lịch, bấm tay được và nhắn được", () => {
    const cover = workflow("detective-cover.yml");

    expect(cover).toContain("schedule:");
    expect(cover).toContain("workflow_dispatch:");
    expect(cover).toContain("pipeline/detective/cover-audit-step.ts");
    expect(namesMissingFrom(cover)).toEqual([]);
  });
});
