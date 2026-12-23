import { appendFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, series } from "@/db/schema";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { EDITION_NOTICE_SUFFIX } from "@/lib/football/constants/edition.constant";
import { footballSlot } from "@/lib/football/edition";
import { FOOTBALL_DUE_OUTPUT, FOOTBALL_PENDING_COMMAND, FOOTBALL_PENDING_OUTPUT, FOOTBALL_PROMPT_NOTICE_PREFIX } from "@/lib/football/constants/publication.constant";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";
import { notifyDelivered } from "@/lib/notify";
import { FootballPromptKey } from "@/lib/prompts/enums/FootballPromptKey.enum";
import { absentPromptKeys, loadPromptPack, rejectedPromptKeys } from "@/lib/prompts/store";
import { loadSecrets } from "@/lib/secrets";
import { hasFootballWork, isResumableEdition } from "./football-edition";
import { listFootballEditions } from "./football-edition-ledger";
import { readDatabaseNow } from "./football-edition-store";
import { settleFootballNotice, takeFootballNotice } from "./football-edition-sweep";

/**
 * Kiểm kho prompt bóng đá và báo chủ kênh đúng một lần; đủ lại thì quên lần báo cũ.
 * @param seriesId - bộ bóng đá
 * @returns true khi còn khoá thiếu hay sai, lượt này phải dừng
 */
export async function missingFootballPrompts(seriesId: number): Promise<boolean> {
  const keys = Object.values(FootballPromptKey);
  const absent = absentPromptKeys(keys);
  const rejected = rejectedPromptKeys(keys);
  const faulty = [...absent, ...rejected];
  const key = `${FOOTBALL_PROMPT_NOTICE_PREFIX}${seriesId}`;
  if (faulty.length === 0) {
    const noticeKey = `${key}${EDITION_NOTICE_SUFFIX}`;
    await db().delete(appSettings).where(eq(appSettings.key, noticeKey));

    return false;
  }

  const names = faulty.join(", ");
  console.warn(`⚠ Kho prompt bóng đá thiếu hoặc sai: ${names}`);
  if (await takeFootballNotice(key)) {
    const text = `⚠ Kênh bóng đá dừng: kho prompt thiếu hoặc sai ${faulty.length} khoá (${names}). Cần seed prompt football.`;
    const delivered = await notifyDelivered(text);
    await settleFootballNotice({ key, delivered });
  }

  return true;
}

async function isDue(seriesId: number): Promise<boolean> {
  const hasWork = await hasFootballWork({ seriesId });
  if (!hasWork || (await studioAiPaused())) {
    return false;
  }

  const blocked = await missingFootballPrompts(seriesId);

  return !blocked;
}

/** Các bộ bóng đá đang tự chạy và còn khung làm được lúc này; đồng thời gửi tin còn nợ. */
export async function footballDueSeries(): Promise<number[]> {
  const rows = await db().select({ id: series.id }).from(series).where(eq(series.channel, FOOTBALL_CHANNEL_KEY));
  const due: number[] = [];
  for (const { id } of rows) {
    if (await isDue(id)) {
      due.push(id);
    }
  }

  return due;
}

/**
 * Video đã có kịch bản mà khung còn dựng tiếp được, để workflow khôi phục và lưu đúng cache cảnh của nó.
 * @param seriesId - bộ bóng đá
 * @returns mã video của khung mới nhất, null khi không có
 */
export async function pendingFootballVideo(seriesId: number): Promise<number | null> {
  const now = await readDatabaseNow();
  const nowMs = now.getTime();
  const { entries } = await listFootballEditions({ seriesId, nowMs });
  const dated = entries.map(({ date, edition, record }) => ({ record, slot: footballSlot({ date, edition }) }));
  const resumable = dated.filter(({ record, slot }) => record.videoId !== null && isResumableEdition({ record, slot, nowMs }));
  const [latest] = resumable.toSorted((left, right) => right.slot.startsAt.getTime() - left.slot.startsAt.getTime());

  return latest?.record.videoId ?? null;
}

async function writeOutput(line: string): Promise<void> {
  console.log(line);
  const outputFile = process.env.GITHUB_OUTPUT;
  if (outputFile) {
    await appendFile(outputFile, `${line}\n`);
  }
}

async function main(): Promise<void> {
  const [command, seriesArgument] = process.argv.slice(2);
  await loadSecrets(true);

  if (command === FOOTBALL_PENDING_COMMAND) {
    const videoId = await pendingFootballVideo(Number(seriesArgument));
    await writeOutput(`${FOOTBALL_PENDING_OUTPUT}=${videoId ?? ""}`);

    return;
  }

  await loadPromptPack();
  const seriesIds = await footballDueSeries();
  await writeOutput(`${FOOTBALL_DUE_OUTPUT}=${JSON.stringify(seriesIds)}`);
}

if (process.argv[1]?.endsWith("football-due.ts")) {
  main().then(
    () => exitWhenUsageSettled(0),
    (error: unknown) => {
      console.error(error);
      void exitWhenUsageSettled(1);
    },
  );
}
