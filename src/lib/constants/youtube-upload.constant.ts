/** Publication starts only after a caller commits this upload reservation state. */
export const YOUTUBE_UPLOAD_RESERVED_STATUS = "uploading" as const;

/** A declined reservation returns the export to the owner for publication. */
export const YOUTUBE_UPLOAD_UNRESERVED_STATUS = "none" as const;

/** The export reached YouTube. */
export const YOUTUBE_UPLOAD_SCHEDULED_STATUS = "scheduled" as const;

/** The upload failed before YouTube accepted a video, so the owner may publish again. */
export const YOUTUBE_UPLOAD_FAILED_STATUS = "failed" as const;

/** Start of `upload_error` when YouTube accepted a video whose id could not be stored. */
export const YOUTUBE_UPLOAD_RECONCILE_PREFIX = "CẦN ĐỐI SOÁT YOUTUBE:";

/** Match pattern of the reconcile marker in SQL `like`. */
export const YOUTUBE_UPLOAD_RECONCILE_PATTERN = `${YOUTUBE_UPLOAD_RECONCILE_PREFIX}%`;
