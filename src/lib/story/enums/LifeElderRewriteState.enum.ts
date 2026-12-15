/** Durable lifecycle of a held elder source and its explicitly approved replacement. */
export enum LifeElderRewriteState {
  /** Source backed up, awaiting an AI attempt. */
  Pending = "pending",
  /** A daily slot has been irreversibly reserved. */
  Generating = "generating",
  /** Generated source committed, awaiting owner action. */
  AwaitingApproval = "awaiting_approval",
  /** Owner created a replacement video while retaining the original release. */
  Approved = "approved",
  /** Original source video remains held after its replacement was approved. */
  Superseded = "superseded",
}
