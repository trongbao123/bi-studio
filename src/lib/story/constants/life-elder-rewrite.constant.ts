/** Irrevocable database attempts permitted per Vietnam calendar day. */
export const LIFE_ELDER_REWRITE_DAILY_LIMIT = 1;
/** Shared advisory lock serializes staging and reservations across workflow processes. */
export const LIFE_ELDER_REWRITE_QUEUE_LOCK = 1984121501;
/** Every rewritten video remains held until the owner explicitly approves its chapter. */
export const LIFE_ELDER_REWRITE_HOLD_STATUS = "held" as const;
/** Existing database foreign-key column shared by both durable queue tables. */
export const LIFE_ELDER_REWRITE_CHAPTER_COLUMN = "chapter_id";
/** Chapter status that sends a held chapter back through the writer before owner review. */
export const LIFE_ELDER_REWRITE_DRAFT_CHAPTER_STATUS = "draft" as const;
/** Existing chapter status set by the explicit owner approval action. */
export const LIFE_ELDER_REWRITE_APPROVED_CHAPTER_STATUS = "approved" as const;
/** Owner-visible reason for holding every eligible original before any generation. */
export const LIFE_ELDER_REWRITE_PENDING_MESSAGE = "Chờ viết lại theo ngách tuổi già; chưa được đăng.";
/** A completed replacement still requires the owner's review. */
export const LIFE_ELDER_REWRITE_APPROVAL_MESSAGE = "Đã viết lại theo ngách tuổi già; chờ chủ kênh duyệt.";

/** An unclaimed render can be moved back to owner review. */
export const LIFE_ELDER_UNCLAIMED_STATUS = "queued" as const;

/** Per-chapter transaction lock preserves original release assets during thumbnail replacement. */
export const LIFE_ELDER_ASSET_LOCK_NAMESPACE = 1984121502;

/** Transaction lock remains held across AI and releases on worker loss. */
export const LIFE_ELDER_REWRITE_WORKER_LOCK = 1984121503;

/** Failed render eligible for another owner-initiated attempt. */
export const LIFE_ELDER_RENDER_FAILED_STATUS = "failed" as const;
