/** Xoá (best-effort) file một vòng vừa bị loại — không bao giờ ném, lỗi xoá chỉ cảnh báo (xem TSDoc `RunQcAndReviseInput.discardRound` ở revision.ts). */
export async function discardLosingRound(discardRound: ((file: string) => Promise<void>) | undefined, file: string): Promise<void> {
  if (!discardRound) return;
  try {
    await discardRound(file);
  } catch (e) {
    console.warn(`⚠ Không xoá được file vòng sửa bị loại (${file}): ${e instanceof Error ? e.message : e}`);
  }
}

