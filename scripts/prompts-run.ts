/** Chạy một tác vụ script: thành công thoát 0, lỗi in thông điệp (không nội dung prompt) rồi thoát 1. */
export function runScript(task: () => Promise<void>): void {
  task().then(
    () => process.exit(0),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(message);
      process.exit(1);
    },
  );
}
