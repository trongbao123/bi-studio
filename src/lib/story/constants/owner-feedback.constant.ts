/** Shared advisory-lock namespace for owner rewriting and explicit chapter approval. */
export const OWNER_REWRITE_LOCK_NAMESPACE = 71932;

/** Maximum length accepted by the feedback form and server action. */
export const OWNER_FEEDBACK_MAX_LENGTH = 4000;

/** Visible lines in the owner feedback editor. */
export const OWNER_FEEDBACK_EDITOR_ROWS = 4;

/** Hạn lease claim viết lại theo góp ý (phút): lớn hơn ngân sách dựng life 230' của pipeline/life-budget.ts để worker khác không claim trùng. */
export const OWNER_REWRITE_LEASE_MINUTES = 240;
