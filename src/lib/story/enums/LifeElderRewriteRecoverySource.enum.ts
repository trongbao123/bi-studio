/** Explicit owner choice after source evidence conflicts with a held rewrite. */
export enum LifeElderRewriteRecoverySource {
  /** Adopt current owner edits without replacing the original backup. */
  Current = "current",
  /** Restore the original backup before reserving another attempt. */
  Backup = "backup",
}
