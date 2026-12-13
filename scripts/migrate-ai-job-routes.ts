/**
 * Chuyển `ai_routing` + `crew_overrides[vai].models` sang `ai_job_routes` (chuỗi AI theo việc).
 * Mặc định DRY-RUN: chỉ đọc DB, in báo cáo, không ghi. `--apply` ghi thật và CHỈ chạy tay sau khi chủ kênh duyệt
 * (thứ tự vận hành: merge → build xong → chờ hết run cũ → apply; run cũ còn đọc `crew_overrides.models`).
 */
import { writeFileSync } from "node:fs";
import { effectiveChainAfter, effectiveChainBefore, formatMigrationReport, planJobMigration } from "@/lib/ai/job-migration";
import { applyMigrationPlan, loadLegacySnapshot } from "@/lib/ai/job-migration-store";
import { describeJobRoute } from "@/lib/ai/job-routing";

const apply = process.argv.includes("--apply");
const reportFile = process.argv.find((arg) => arg.startsWith("--report="))?.slice("--report=".length);

async function main(): Promise<void> {
  const snapshot = await loadLegacySnapshot();
  const plan = planJobMigration(snapshot);
  const before = effectiveChainBefore("writer", snapshot).map(describeJobRoute).join(" → ");
  const after = effectiveChainAfter("writer", plan.overrides).map(describeJobRoute).join(" → ");
  const lines = [
    apply ? "== MIGRATE ai_job_routes (--apply) ==" : "== MIGRATE ai_job_routes (DRY-RUN, chỉ đọc) ==",
    formatMigrationReport(plan),
    "",
    `Writer — chuỗi hiệu lực trước: ${before}`,
    `Writer — chuỗi hiệu lực sau:   ${after}`,
    before === after ? "Writer: KHÔNG đổi." : "Writer: CÓ ĐỔI — xem lại trước khi apply!",
  ];
  const text = lines.join("\n");
  console.log(text);
  if (reportFile) writeFileSync(reportFile, text);
  if (!apply) return;
  await applyMigrationPlan(plan, snapshot);
  console.log(plan.changed ? "Đã ghi." : "Không có gì để ghi.");
}

main().then(() => process.exit(0), (error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
