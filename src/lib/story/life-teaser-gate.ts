import type { OpeningStyle } from "@/lib/story/enums/OpeningStyle.enum";
import { channelProfile } from "@/lib/channel-profile";
import type { Chapter, OpeningGateState, Series } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { RoutedTextProvider } from "@/lib/ai/types";
import type { CrewRoleId } from "@/lib/crew/roster";
import type { CrewJobCtx, CrewJobHandle, CrewRecorder } from "../../../pipeline/crew";
import { combineOpeningGate, openingGateVerdict, shouldPolishOpening } from "./editor";
import { isLifeStory } from "./life";
import { lifePromiseOf } from "./life-promise";
import { assembleLifeTeaser, lifeNarratorFirstPerson, splitLifeTeaser } from "./life-teaser";
import { lifeOpeningStyleFor } from "./life-rival-opening";
import { attachLifeTeaser } from "./life-teaser-step";

/** Kết quả một cổng kịch bản: content sau xử lý, trạng thái cổng gộp, và cảnh báo khi cho qua dù điểm chưa tới ngưỡng. */
export type GateOutcome = {
  /** Kiểu đã chấm cho bản mở hiện tại. Null xoá kiểu khi mất lời dẫn, undefined giữ cột cũ khi cổng bị hoãn. */
  openingStyle?: OpeningStyle | null;
  /** Content sau xử lý. */
  content: string;
  /** Trạng thái cổng đã gộp (null = đạt). */
  openingGate: OpeningGateState | null;
  /** Cảnh báo khi chương được cho qua dù chưa đạt hẳn. */
  warning: string | null;
};

/** Vai ghi `crew_jobs` cho bước teaser (cùng vai biên tập kịch bản chấm mở đầu). */
// clean-scan-allow: CrewRoleId là union của sổ nhân sự (roster.ts) — service.ts/script-critic.ts cũng gọi recorder.start với literal này
const TEASER_CREW_ROLE: CrewRoleId = "script-editor";

/** Tóm tắt ghi vào `crew_jobs` khi teaser đạt. */
const TEASER_PASSED_SUMMARY = "Trailer: đạt";

/** Đầu vào `onLifeBody`. */
type LifeBodyWork<T extends { content: string }> = {
  /** Có phải chuyện đời — chỉ chuyện đời mới có teaser để bóc. */
  life: boolean;
  /** Content có thể mở bằng teaser + câu nối. */
  content: string;
  /** Việc chạy trên thân (không teaser). */
  work: (body: string) => Promise<T>;
};

/**
 * Chạy `work` trên THÂN truyện rồi gắn lại teaser + câu nối cũ (nếu content có) — biên tập mở đầu, Script Doctor và viết lại mở đầu chỉ được sửa thân,
 * không bao giờ viết đè teaser (LIFE-OPENING-PROMISE AC-5). Không phải chuyện đời hoặc không có teaser thì `work` chạy trên cả content.
 */
export async function onLifeBody<T extends { content: string }>(job: LifeBodyWork<T>): Promise<T> {
  const parts = job.life ? splitLifeTeaser(job.content) : { teaser: null, bridge: null, body: job.content };
  const result = await job.work(parts.body);
  if (parts.teaser === null || parts.bridge === null) {
    return result;
  }

  const content = assembleLifeTeaser(parts.teaser, parts.bridge, result.content);

  return { ...result, content };
}

/** Đầu vào `applyTeaserGate`. */
type TeaserGateInput = {
  /** Chương đang chốt (dàn ý + tiêu đề cho lời hứa và ngôi kể). */
  chapter: Chapter;
  /** Bộ truyện (chỉ chuyện đời mới có bước teaser). */
  s: Series;
  /** Kết quả các cổng trước (mở đầu, Critic/Script Doctor). */
  outcome: GateOutcome;
  /** AI viết trailer và câu chuyển. */
  ai: RoutedTextProvider;
  /** Sổ nhân sự ghi lượt chạy. */
  recorder: CrewRecorder;
  /** Ngữ cảnh ghi `crew_jobs`. */
  ctx: CrewJobCtx;
};

/** Gắn teaser rồi gộp verdict vào cổng (ghi kết quả lên `job`). */
async function attachTeaser(o: TeaserGateInput, job: CrewJobHandle): Promise<GateOutcome> {
  const channelName = channelProfile(o.s.channel).youtubeTitle ?? o.s.title;
  const requiredOpeningStyle = o.chapter.openingStyle ? undefined : lifeOpeningStyleFor(o.chapter.number);
  const attached = await attachLifeTeaser({
    content: o.outcome.content,
    promise: lifePromiseOf(o.chapter),
    channelName,
    openingStyle: o.chapter.openingStyle,
    requiredOpeningStyle,
    narratorFirstPerson: lifeNarratorFirstPerson(o.chapter.outline),
    ai: o.ai,
  });
  if (attached.warning) {
    await job.returned(attached.warning);
  } else {
    await job.done({ summary: TEASER_PASSED_SUMMARY });
  }

  const teaserGate = openingGateVerdict({ warning: attached.warning, skipped: false });
  const openingGate = combineOpeningGate(o.outcome.openingGate, teaserGate);

  return { ...o.outcome, content: attached.content, openingStyle: attached.openingStyle ?? null, openingGate };
}

/** Hết quota → cổng "pending" (lượt chấm bù sau làm tiếp, chương vẫn lưu "draft"); lỗi khác thì ném lại. */
function pendingOnQuota(error: unknown, outcome: GateOutcome): GateOutcome {
  if (!(error instanceof QuotaExhaustedError)) {
    throw error;
  }

  const pending = openingGateVerdict({ warning: null, skipped: true });
  const openingGate = combineOpeningGate(outcome.openingGate, pending);

  return { ...outcome, openingGate };
}

/**
 * Bước teaser (LIFE-OPENING-PROMISE AC-4) — chạy CUỐI, sau Critic/Script Doctor, để mọi bước sửa trước đó chỉ động vào thân. Chỉ chuyện đời và chỉ
 * ngoài Vercel và chỉ khi các cổng trước đã đạt (cổng "pending"/"blocked" thì để lượt chấm bù làm — tránh dựng teaser trên thân sắp bị Critic sửa). Trượt hết lượt → "blocked" ("Teaser: …"); hết quota → "pending", không ném.
 */
export async function applyTeaserGate(o: TeaserGateInput): Promise<GateOutcome> {
  const isGateClear = o.outcome.openingGate === null;
  const isApplicable = isLifeStory(o.s) && shouldPolishOpening() && isGateClear;
  if (!isApplicable) {
    return o.outcome;
  }

  const job = await o.recorder.start(TEASER_CREW_ROLE, o.ctx);
  try {
    return await attachTeaser(o, job);
  } catch (error) {
    await job.fail(error);

    return pendingOnQuota(error, o.outcome);
  }
}
