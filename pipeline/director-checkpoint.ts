import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { storyboardSchema, type DirectedScene } from "@/lib/story/storyboard";

const savedStoryboardSchema = storyboardSchema.refine(plan => plan.scenes.length > 0, "Storyboard thiếu phân cảnh.");

type Storyboard = { scenes: DirectedScene[]; model?: string };
type DirectorCheckpoint = {
  videoId: number;
  inputs: readonly string[];
  generate(): Promise<Storyboard>;
  log(message: string): void;
};

/** Reuse the persisted winner when two workers prepare the same storyboard revision. */
export async function checkpointDirector({ videoId, inputs, generate, log }: DirectorCheckpoint): Promise<Storyboard> {
  const digest = createHash("sha256").update(JSON.stringify(inputs)).digest("hex");
  const key = `history-storyboard:v1:${videoId}:${digest}`;
  async function read() {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key));
    if (!row) return undefined;
    const { scenes } = savedStoryboardSchema.parse(row.value);
    const model = (row.value as Storyboard).model;
    return { scenes, model: typeof model === "string" ? model : undefined };
  }
  const existing = await read();
  if (existing) {
    log(`Dùng lại storyboard ${digest.slice(0, 8)} · ${existing.scenes.length} cảnh gốc`);
    return existing;
  }
  const plan = await generate();
  savedStoryboardSchema.parse(plan);
  const inserted = await db().insert(appSettings).values({ key, value: plan }).onConflictDoNothing().returning({ key: appSettings.key });
  if (!inserted.length) {
    const saved = await read();
    if (!saved) throw new Error("Không đọc được storyboard vừa lưu.");
    return saved;
  }
  log(`Đã lưu storyboard ${digest.slice(0, 8)} · ${plan.scenes.length} cảnh gốc`);
  return plan;
}
