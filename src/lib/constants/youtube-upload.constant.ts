/** Publication starts only after a caller commits this upload reservation state. */
export const YOUTUBE_UPLOAD_RESERVED_STATUS = "uploading" as const;

/** A declined reservation returns the export to the owner for publication. */
export const YOUTUBE_UPLOAD_UNRESERVED_STATUS = "none" as const;
