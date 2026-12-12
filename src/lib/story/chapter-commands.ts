/** Công cụ chạy từ trang chương, mỗi công cụ ứng với một lệnh CLI của pipeline (`render.yml`). */
export type ChapterToolRequest = { tool: "doctorscore" | "architectdry"; chapterId: number };

/** Id đi tiếp vào lệnh GitHub Actions nên chỉ nhận số nguyên dương. */
function assertPositiveId(id: number): void {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("ID không hợp lệ.");
}

/** Chuỗi lệnh gửi cho `dispatchCommand`. */
export function chapterToolCommand(request: ChapterToolRequest): string {
  assertPositiveId(request.chapterId);
  return `${request.tool}:${request.chapterId}`;
}
