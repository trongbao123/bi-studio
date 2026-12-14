import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ rows: new Map<string, unknown>(), writes: [] as { key: string; value: unknown }[] }));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [...store.rows].map(([key, value]) => ({ key, value })) }) }),
    insert: () => ({
      values: (row: { key: string; value: unknown }) => ({
        onConflictDoUpdate: async ({ set }: { set: { value: unknown } }) => {
          store.writes.push({ key: row.key, value: set.value });
          store.rows.set(row.key, set.value);
        },
      }),
    }),
  }),
}));

import { applyMigrationPlan, loadLegacySnapshot, LEGACY_CREW_BACKUP_KEY, LEGACY_ROUTING_BACKUP_KEY } from "./job-migration-store";
import { planJobMigration } from "./job-migration";

const WRITER_EXTRA = [{ provider: "gemini-cli", model: "gemini-4-neon-high" }, { provider: "openrouter", model: "x" }];

beforeEach(() => {
  store.rows.clear();
  store.writes.length = 0;
  store.rows.set("ai_routing", { story: [{ provider: "claude-cli", model: "opus" }] });
  store.rows.set("crew_overrides", { writer: { models: WRITER_EXTRA }, "video-artist": { enabled: true } });
});

describe("loadLegacySnapshot (chỉ đọc)", () => {
  it("đọc ai_routing, crew_overrides, ai_job_routes; không ghi gì", async () => {
    const snapshot = await loadLegacySnapshot();
    expect(snapshot.aiRouting).toEqual({ story: [{ provider: "claude-cli", model: "opus" }] });
    expect(snapshot.jobRoutes).toBeNull();
    expect(store.writes).toEqual([]);
  });
});

describe("applyMigrationPlan (--apply)", () => {
  it("sao lưu khoá cũ, ghi ai_job_routes, bỏ models khỏi crew_overrides, KHÔNG xoá ai_routing", async () => {
    const plan = planJobMigration(await loadLegacySnapshot());
    await applyMigrationPlan(plan, await loadLegacySnapshot());
    expect(store.rows.get(LEGACY_ROUTING_BACKUP_KEY)).toEqual({ story: [{ provider: "claude-cli", model: "opus" }] });
    expect(store.rows.get(LEGACY_CREW_BACKUP_KEY)).toMatchObject({ writer: { models: WRITER_EXTRA } });
    expect(store.rows.get("ai_job_routes")).toEqual({ writer: [{ provider: "gemini-cli", model: "gemini-4-neon-high" }] });
    expect(store.rows.get("crew_overrides")).toEqual({ "video-artist": { enabled: true } });
    expect(store.rows.get("ai_routing")).toEqual({ story: [{ provider: "claude-cli", model: "opus" }] });
  });

  it("chạy 2 lần: bản sao lưu đầu không bị ghi đè bằng dữ liệu đã migrate", async () => {
    await applyMigrationPlan(planJobMigration(await loadLegacySnapshot()), await loadLegacySnapshot());
    const backupAfterFirst = JSON.stringify(store.rows.get(LEGACY_CREW_BACKUP_KEY));
    const second = await loadLegacySnapshot();
    await applyMigrationPlan(planJobMigration(second), second);
    expect(JSON.stringify(store.rows.get(LEGACY_CREW_BACKUP_KEY))).toBe(backupAfterFirst);
  });

  it("plan không đổi gì thì không ghi", async () => {
    store.rows.set("crew_overrides", { "video-artist": { enabled: true } });
    const snapshot = await loadLegacySnapshot();
    const plan = planJobMigration(snapshot);
    expect(plan.changed).toBe(false);
    await applyMigrationPlan(plan, snapshot);
    expect(store.writes).toEqual([]);
  });
});
