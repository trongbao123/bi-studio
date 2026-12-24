import { and, eq, inArray, isNull, lt, ne, or, type SQL, sql } from "drizzle-orm";
import { type Video, videos } from "@/db/schema";
import { withoutRunningLegacyEdit } from "@/lib/crew/manual-edit-lease";
import { isHistoryStory } from "@/lib/story/history";
import {
  HEARTBEAT_DEAD_MINUTES, HISTORY_DEAD_MINUTES, MS_PER_MINUTE, STATUS_AWAITING_APPROVAL, STATUS_FAILED, STATUS_HELD, STATUS_QUEUED, STATUS_READY, STATUS_RENDERING,
  UPLOAD_UPLOADING,
} from "./constants/monitor.constant";

/** Video nào, lúc nào. */
export interface RequeueContext {
  /** Bây giờ. */
  now: Date;
  /** Thể loại bộ truyện: lịch sử có đoạn im rất dài mà vẫn sống. */
  genre: string;
}

const IDLE_STATUSES: Video["status"][] = [STATUS_QUEUED, STATUS_READY, STATUS_FAILED, STATUS_HELD, STATUS_AWAITING_APPROVAL];

function isDeadRender({ now, genre }: RequeueContext): SQL | undefined {
  const deadMinutes = isHistoryStory({ genre }) ? HISTORY_DEAD_MINUTES : HEARTBEAT_DEAD_MINUTES;
  const idleMs = deadMinutes * MS_PER_MINUTE;
  const idleSince = new Date(now.getTime() - idleMs);
  const isMachineRun = sql`${videos.meta}->'compilation' is null and ${videos.meta}->'manualEditLease' is null
    and ${videos.meta}->>'historyFinishPending' is distinct from 'true'`;

  return and(eq(videos.status, STATUS_RENDERING), lt(videos.updatedAt, idleSince), isMachineRun, withoutRunningLegacyEdit());
}

/**
 * Video được bấm dựng lại: chưa đăng, không đang đăng hay chờ viết lại, và không máy nào đang làm.
 * Lượt dựng im nhịp tim quá ngưỡng cũng được, với đúng các chốt chặn của pipeline/render-liveness.ts.
 * @param context - bây giờ và thể loại bộ truyện
 * @returns điều kiện SQL
 */
export function isRequeueable({ now, genre }: RequeueContext): SQL | undefined {
  const isNotRewriting = sql`${videos.meta}->>'slimRewriting' is distinct from 'true'`;
  const isIdle = or(inArray(videos.status, IDLE_STATUSES), isDeadRender({ now, genre }));

  return and(ne(videos.uploadStatus, UPLOAD_UPLOADING), isNull(videos.youtubeVideoId), isNotRewriting, isIdle);
}
