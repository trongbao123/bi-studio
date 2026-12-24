import type { Video } from "@/db/schema";
import type { NodeId } from "@/lib/flow/model";
import { MonitorStage } from "../enums/MonitorStage.enum";
import { MonitorState } from "../enums/MonitorState.enum";

/** Số mili giây một phút. */
export const MS_PER_MINUTE = 60_000;

/** Số phút một giờ. */
export const MINUTES_PER_HOUR = 60;

/** Số giờ một ngày. */
export const HOURS_PER_DAY = 24;

/** Chrome không hỏi việc quá ngần này phút thì coi là vắng. */
export const BROWSER_ABSENT_MINUTES = 10;

/** Đang dựng mà nhịp tim im quá ngần này phút thì máy đã tắt; bằng ngưỡng của pipeline/render-liveness.ts vì có đoạn sống mà không ghi nhịp. */
export const HEARTBEAT_DEAD_MINUTES = 30;

/** Như trên, cho video lịch sử: có đoạn gọi AI rất dài không ghi nhịp. */
export const HISTORY_DEAD_MINUTES = 420;

/** Đăng quá ngần này phút là hỏng. */
export const UPLOAD_STUCK_MINUTES = 60;

/** Xếp hàng quá ngần này phút là chậm. */
export const QUEUE_SLOW_MINUTES = 360;

/** Ghép bản cuối quá ngần này phút là chậm (đo trên DB thật 23/12: lâu nhất 77 phút). */
export const JOIN_SLOW_MINUTES = 90;

/** Số phút đứng yên tối đa của từng chặng trước khi coi là chậm. */
export const STAGE_SLOW_MINUTES: Record<MonitorStage, number> = {
  [MonitorStage.Title]: 20,
  [MonitorStage.Voice]: 15,
  [MonitorStage.Art]: 20,
  [MonitorStage.Video]: 20,
  [MonitorStage.Publish]: UPLOAD_STUCK_MINUTES,
};

/** Một ảnh lỗi từ ngần này lần thì cần chủ kênh xem. */
export const IMAGE_FAIL_ATTEMPTS = 3;

/** Lời extension báo khi ChatGPT hết lượt vẽ. */
export const CHAT_LIMIT_PATTERN = /limit|quota|hết lượt|hạn mức/i;

/** Dưới tỉ lệ này thì số đã xong còn quá ít để ước lượng. */
export const ETA_MIN_RATIO = 0.1;

/** Còn dưới ngần này giờ tới giờ đăng là sát giờ. */
export const SCHEDULE_TIGHT_HOURS = 6;

/** Còn tối đa ngần này giờ tới giờ đăng là để ý. */
export const SCHEDULE_WATCH_HOURS = 12;

/** Số video đang làm hiện trên trang. */
export const JOB_PREVIEW_LIMIT = 5;

/** Số dòng ở mục Vừa xong. */
export const FEED_LIMIT = 5;

/** Các bước pipeline có chặng trên trang, theo thứ tự làm. */
export const STAGE_STEPS: readonly { step: NodeId; stage: MonitorStage }[] = [
  { step: "agent", stage: MonitorStage.Title },
  { step: "tts", stage: MonitorStage.Voice },
  { step: "images", stage: MonitorStage.Art },
  { step: "video", stage: MonitorStage.Video },
  { step: "youtube", stage: MonitorStage.Publish },
];

/** Thứ tự hiện video đang làm: cái cần bạn đứng trước. */
export const STATE_ORDER: Record<MonitorState, number> = {
  [MonitorState.NeedsOwner]: 0,
  [MonitorState.Slow]: 1,
  [MonitorState.Running]: 2,
  [MonitorState.Waiting]: 3,
  [MonitorState.Broken]: 4,
  [MonitorState.Old]: 5,
};

/** Trạng thái video: xếp hàng. */
export const STATUS_QUEUED: Video["status"] = "queued";

/** Trạng thái video: đang dựng. */
export const STATUS_RENDERING: Video["status"] = "rendering";

/** Trạng thái video: dựng xong. */
export const STATUS_READY: Video["status"] = "ready";

/** Trạng thái video: dừng vì lỗi. */
export const STATUS_FAILED: Video["status"] = "failed";

/** Trạng thái video: đã đăng. */
export const STATUS_PUBLISHED: Video["status"] = "published";

/** Trạng thái video: chờ duyệt. */
export const STATUS_AWAITING_APPROVAL: Video["status"] = "awaiting_approval";

/** Trạng thái video: bị giữ. */
export const STATUS_HELD: Video["status"] = "held";

/** Trạng thái đăng: đang đăng. */
export const UPLOAD_UPLOADING: Video["uploadStatus"] = "uploading";

/** Trạng thái đăng: đăng lỗi. */
export const UPLOAD_FAILED: Video["uploadStatus"] = "failed";

/** Trần số video đọc một lần. */
export const FACT_VIDEO_LIMIT = 100;

/** Video vừa xong trong ngần này ngày thì được kể ở mục Vừa xong. */
export const FEED_WINDOW_DAYS = 2;

const PLAIN_NUMBER = "numeric";

/** Ngày và tháng ngắn theo giờ Việt Nam. */
export const MONITOR_DAY_FORMAT = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: PLAIN_NUMBER, month: PLAIN_NUMBER });
