import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { crewLessons, type CrewLessonStatus } from "@/db/schema";
import { CrewPromptKey } from "@/lib/prompts/enums/CrewPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import type { CrewRoleId } from "./roster";

const ACTIVE_LESSON_LIMIT = 5;
const TRIAL_LESSON_LIMIT = 3;

type CrewLessonScope = { role: CrewRoleId; channel: string };

type CrewLessonQuery = CrewLessonScope & {
  status: Exclude<CrewLessonStatus, "retired">;
  limit: number;
};

async function readLessonRules({ role, channel, status, limit }: CrewLessonQuery) {
  return db()
    .select({ rule: crewLessons.rule })
    .from(crewLessons)
    .where(and(eq(crewLessons.role, role), eq(crewLessons.channel, channel), eq(crewLessons.status, status)))
    .orderBy(desc(crewLessons.createdAt), desc(crewLessons.id))
    .limit(limit);
}

/** Giới hạn bài học theo vai và kênh hiện tại, ưu tiên quy tắc mới nhất trong từng trạng thái. */
export async function lessonsFor(scope: CrewLessonScope): Promise<string> {
  if (!process.env.DB_URL && !process.env.DATABASE_URL) return "";

  try {
    const [active, trial] = await Promise.all([
      readLessonRules({ ...scope, status: "active", limit: ACTIVE_LESSON_LIMIT }),
      readLessonRules({ ...scope, status: "trial", limit: TRIAL_LESSON_LIMIT }),
    ]);
    const rules = [...active.map(({ rule }) => `- ${rule}`), ...trial.map(({ rule }) => `- ${rule} (đang thử)`)];
    if (!rules.length) return "";

    const heading = promptText(CrewPromptKey.LessonsHeading);

    return [heading, ...rules].join("\n");
  } catch (error) {
    console.warn(`Không đọc được Sổ kinh nghiệm cho ${scope.role}/${scope.channel}:`, error instanceof Error ? error.message : error);
    return "";
  }
}

type CrewLessonPrompt = { text: string; lessons: string };

/** Bài học hướng dẫn cách thể hiện. Nội dung gốc và các ràng buộc của vai vẫn có ưu tiên cao hơn. */
export function withCrewLessons({ text, lessons }: CrewLessonPrompt): string {
  if (!lessons) return text;

  const applied = promptText(CrewPromptKey.LessonsApply, { text, lessons });

  return applied;
}
