import { LIFE_ELDER_OUTLINE_ENDINGS } from "./constants/life-elder.constant";
import { ownerRewriteInstruction } from "./owner-feedback";
// Story Architect chuyện đời — phần ĐIỀU PHỐI I/O: 2 lượt AI (5 hướng → hồ sơ truyện), lưu `chapters.story_bible`, ghi `crew_jobs`.
// Phần thuần (schema, prompt, chọn hướng) ở life-bible.ts; hồ sơ nháp được Outline Doctor chấm + sửa (life-outline-rounds.ts) trước khi lưu. Mọi lỗi của Architect (kể cả hết quota) chỉ làm hồ sơ vắng mặt:
// Writer vẫn viết kiểu cũ, không dừng cả lượt daily vì một vai phụ.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, type Chapter } from "@/db/schema";
import type { RoutedTextProvider } from "@/lib/ai/types";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";
import { reportWriteProgress } from "./write-progress";
import { WriteProgressStep } from "./enums/WriteProgressStep.enum";
import { getLifeReference } from "./life-reference";
import { assertLifeElderSourceWritable, saveWritableChapter } from "./life-elder-hold";
import { shouldPolishOpening } from "./editor";
import { lifeAvoidOverusedMotifs, type LifeAvoid } from "./life-anti-template";
import { freshenBibleNames } from "./life-names";
import {
  currentLifeBible,
  lifeBiblePrompt,
  lifeBibleSourceKey,
  lifeDirectionsPrompt,
  lifeDirectionsSchema,
  lifeArchitectJobOutput,
  lifeStoryBibleSchema,
  pickLifeDirection,
  type LifeStoryBible,
  type PickedLifeDirection,
} from "./life-bible";
import { runLifeOutlineDoctorRounds, type LifeOutlineOutcome } from "./life-outline-rounds";

const DIRECTIONS_TEMPERATURE = 0.9;
const BIBLE_TEMPERATURE = 0.6;
const DIRECTIONS_MAX_OUTPUT_TOKENS = 9000;
const BIBLE_MAX_OUTPUT_TOKENS = 12000;
/** Đầu vào `ensureLifeStoryBible`. `avoid`: đồ vật + câu mở đầu các truyện gần đây (service đọc DB) để Architect không chọn lại. */
export type EnsureLifeStoryBibleInput = {
  chapter: Chapter;
  ai: RoutedTextProvider;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
  avoid?: LifeAvoid;
};

/**
 * Đảm bảo chương chuyện đời có hồ sơ truyện còn hiệu lực trước lượt viết đầu. Đã có (khớp tiêu đề + dàn ý hiện tại)
 * thì trả lại, không tốn lượt AI. Chạy trên Vercel (giới hạn 300s) thì bỏ qua → null. Còn lại: 5 hướng → chọn →
 * dựng hồ sơ → lưu. AI/DB lỗi gì cũng ghi job thất bại rồi trả null (Writer viết kiểu cũ).
 */
export async function ensureLifeStoryBible(o: EnsureLifeStoryBibleInput): Promise<LifeStoryBible | null> {
  const existing = currentLifeBible(o.chapter);
  if (existing) return existing;
  if (!shouldPolishOpening()) return null;

  await reportWriteProgress(o.chapter.id, { step: WriteProgressStep.Architect });
  const job = await o.recorder.start("story-architect", o.ctx);
  try {
    const { directions, picked, draft, story } = await draftLifeStoryBible(o);
    const outline = await runLifeOutlineDoctorRounds({ draft, story, ai: o.ai, recorder: o.recorder, ctx: o.ctx });
    if (outline.ending === LIFE_ELDER_OUTLINE_ENDINGS.error && ownerRewriteInstruction.getStore()?.draft) {
      throw new Error("Không chấm được dàn ý.");
    }
    const stored = await persistLifeStoryBible(o.chapter, { ...outline.bible, sourceKey: lifeBibleSourceKey(o.chapter.title, o.chapter.outline) });
    await job.done({
      summary: `Chọn hướng ${picked.index + 1}/${directions.length} (tổng ${picked.total} điểm); hồ sơ ${outline.bible.acts.length} hồi, ${outline.bible.twists.length} bước ngoặt, ${outline.bible.characters.length} nhân vật${describeOutlineScore(outline)}`,
      output: lifeArchitectJobOutput({ directions, picked, bible: stored, outline: { revised: outline.bible !== draft, score: outline.score, scoreHistory: outline.scoreHistory, ending: outline.ending } }),
      model: o.ai.lastModel,
    });
    return stored;
  } catch (e) {
    console.warn("⚠ Story Architect lỗi — viết truyện không có hồ sơ:", e instanceof Error ? e.message.slice(0, 200) : e);
    await job.fail(e);
    if (ownerRewriteInstruction.getStore()?.draft) {
      throw e;
    }
    return null;
  }
}

const OUTLINE_ENDING_NOTE: Record<LifeOutlineOutcome["ending"], string> = {
  passed: "",
  "round-limit": ", hết lượt vẫn dưới ngưỡng",
  error: ", dừng vì lỗi AI",
  "no-fixable-findings": ", dừng vì không còn lỗi để sửa",
  disabled: "",
};

/** Đoạn cuối summary job story-architect: điểm dàn ý của bản được lưu, lịch sử điểm và lý do dừng; rỗng khi Outline Doctor tắt, và nói rõ khi chưa chấm được lượt nào. */
function describeOutlineScore({ score, scoreHistory, ending }: LifeOutlineOutcome): string {
  if (ending === "disabled") return "";
  if (score === null) return `; Dàn ý chưa chấm được${OUTLINE_ENDING_NOTE[ending]}`;
  return `; Dàn ý ${score}/100 (lượt chấm: ${scoreHistory.join(" → ")}${OUTLINE_ENDING_NOTE[ending]})`;
}

/** Đầu vào `draftLifeStoryBible`: tiêu đề/dàn ý/số truyện của chương, AI và truyện cần tránh lặp. */
export interface DraftLifeStoryBibleInput {
  /** Locked story source, including an elder identity for new stories. */
  chapter: Pick<Chapter, "title" | "outline" | "number"> & Partial<Pick<Chapter, "elderProfile">>;
  /** Routed provider shared by both Architect calls. */
  ai: RoutedTextProvider;
  /** Existing channel motifs to avoid. */
  avoid?: LifeAvoid;
}

/** Hai lượt AI của Architect: 5 hướng → code chọn hướng → hồ sơ theo hướng đã chọn (chưa lưu; lệnh architectdry dùng lại). */
export async function draftLifeStoryBible(o: DraftLifeStoryBibleInput) {
  const referenceLesson = (await getLifeReference())?.lesson;
  const architectInput = { title: o.chapter.title, outline: o.chapter.outline, number: o.chapter.number, avoid: o.avoid, referenceLesson, elderProfile: o.chapter.elderProfile ?? undefined };
  const common = { job: "story-architect", tier: "quality", sensitivePrompt: true } as const;
  const { directions } = await o.ai.generateJson({ ...lifeDirectionsPrompt(architectInput), ...common, schema: lifeDirectionsSchema, temperature: DIRECTIONS_TEMPERATURE, maxOutputTokens: DIRECTIONS_MAX_OUTPUT_TOKENS });
  const picked: PickedLifeDirection = pickLifeDirection(directions, lifeAvoidOverusedMotifs(o.avoid));
  const generated = await o.ai.generateJson({ ...lifeBiblePrompt({ ...architectInput, direction: picked.direction }), ...common, schema: lifeStoryBibleSchema, temperature: BIBLE_TEMPERATURE, maxOutputTokens: BIBLE_MAX_OUTPUT_TOKENS });
  const usedNames = (o.avoid?.stories ?? []).flatMap((story) => story.names ?? []);
  const fresh = freshenBibleNames(generated, usedNames, `${o.chapter.title}\n${o.chapter.outline}`, o.chapter.number);
  if (fresh.unresolved.length) {
    console.warn(`⚠ Tên nhân vật trùng truyện gần đây nhưng nằm trong tiêu đề/dàn ý, giữ nguyên: ${fresh.unresolved.join(", ")}`);
  }

  return { directions, picked, draft: fresh.bible, story: architectInput };
}

/** Preserve concurrent valid Architect output and reject writes to a changed or held source. */
async function persistLifeStoryBible(chapter: Chapter, bible: LifeStoryBible): Promise<LifeStoryBible> {
  try {
    await saveWritableChapter({ source: chapter, changes: { storyBible: bible, updatedAt: new Date() } });
    return bible;
  } catch (error) {
    await assertLifeElderSourceWritable(chapter.id);
    const [row] = await db().select({ title: chapters.title, outline: chapters.outline, storyBible: chapters.storyBible }).from(chapters).where(eq(chapters.id, chapter.id));
    const unchangedPlan = row && row.title === chapter.title && row.outline === chapter.outline;
    const existing = unchangedPlan ? currentLifeBible(row) : null;
    if (!existing) {
      throw error;
    }

    return existing;
  }
}
