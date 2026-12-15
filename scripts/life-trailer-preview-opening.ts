/** Đoạn còn lại của cùng chương, lấy từ nguồn trước khi chuyển giọng. */
type PreviewOpeningInput = {
  /** Toàn bộ thân được cổng cuối chấp nhận. */
  revisedBody: string;
  /** Phần chương nằm sau cả hai lượt sửa đầu thân. */
  sourceSuffix: string;
};

/** Tách văn bản đem thu theo ranh giới chương gốc; dừng nếu Writer đã sửa ngoài phạm vi. */
export function revisedPreviewOpening({ revisedBody, sourceSuffix }: PreviewOpeningInput): string {
  if (!sourceSuffix || !revisedBody.endsWith(sourceSuffix)) {
    throw new Error("Không đối chiếu được phần sau của chương với dữ liệu gốc.");
  }

  const boundary = revisedBody.length - sourceSuffix.length;
  const opening = revisedBody.slice(0, boundary).trimEnd();

  return opening;
}
