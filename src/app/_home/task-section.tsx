import { connection } from "next/server";
import { Bone } from "@/components/skeletons";
import { TASK_SKELETON_ROWS, TASKS_ARIA_LABEL } from "./constants/home-view.constant";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { loadHomeTasks } from "./load-tasks";
import { settleSection } from "./section";
import { TaskBoard, TaskErrorView } from "./task-board";

/**
 * Khung xương khối việc khi đang tải.
 * @returns khung xương
 */
export function TaskSkeleton() {
  const rows = Array.from({ length: TASK_SKELETON_ROWS }, (_, index) => index);

  return (
    <section className="ui-card ui-tasks" aria-busy="true" aria-label={TASKS_ARIA_LABEL}>
      <header className="ui-card-head"><h2>Việc cần bạn</h2></header>
      <div className="ui-skrows">{rows.map((row) => <Bone key={`task-skeleton-${row}`} className="h-20 w-full rounded-xl" />)}</div>
    </section>
  );
}

/**
 * Khối việc cần bạn của phạm vi đang xem; lỗi đọc chỉ làm khối này hiện trạng thái lỗi.
 * @returns khối việc
 */
export async function TaskSection() {
  await connection();
  const section = await settleSection("việc cần bạn", () => loadHomeTasks(new Date()));
  if (section.status === SectionStatus.Failed) {
    return <TaskErrorView />;
  }

  return <TaskBoard data={section.data} />;
}
