/** Tuỳ chọn của lượt nạp bù. */
export interface BackfillArgs {
  /** Chỉ liệt kê, không gọi Analytics và không ghi gì. */
  dryRun: boolean;
}

/** Cờ cho phép ghi thật lên prod. */
const APPLY_FLAG = "--apply";

/** Cờ ép chạy thử, thắng cả `--apply`. */
const DRY_RUN_FLAG = "--dry-run";

/**
 * Đọc đối số dòng lệnh của lượt nạp bù: mặc định chạy thử, chỉ `--apply` mới ghi thật.
 * @param argv - các đối số sau tên script
 * @returns tuỳ chọn
 */
export function parseBackfillArgs(argv: string[]): BackfillArgs {
  const isForcedDry = argv.includes(DRY_RUN_FLAG);
  const isApplied = argv.includes(APPLY_FLAG);

  return { dryRun: isForcedDry || !isApplied };
}
