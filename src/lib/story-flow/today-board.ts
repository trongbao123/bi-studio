import { cache } from "react";
import { loadStoryBoard } from "./board";
import { countOwnerTasks, groupTodayRows, type TodayGroups } from "./today";

/**
 * Ba nhóm việc của Hôm nay cho hai kênh đang chạy; một lần đọc dùng chung trong cùng một yêu cầu (menu và trang).
 * @returns ba nhóm, gấp trước
 */
export const loadTodayGroups = cache(async (): Promise<TodayGroups> => {
  const rows = await loadStoryBoard({ channel: null, paused: false });

  return groupTodayRows(rows);
});

/**
 * Số việc cần chủ kênh cho badge menu; lỗi đọc thì không hiện số.
 * @returns số việc, hoặc null khi chưa đọc được
 */
export async function loadOwnerTaskCount(): Promise<number | null> {
  try {
    const groups = await loadTodayGroups();

    return countOwnerTasks(groups).owner;
  } catch (error) {
    console.error("menu: không đọc được số việc cần chủ kênh", error);

    return null;
  }
}
