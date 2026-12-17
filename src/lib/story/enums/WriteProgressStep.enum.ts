/** Bước hiện tại của lượt viết chương. */
export enum WriteProgressStep {
  /** Lên dàn ý. */
  Outline = "outline",
  /** Story Architect dựng hồ sơ truyện. */
  Architect = "architect",
  /** Writer viết từng phần của kịch bản. */
  Writer = "writer",
  /** Chấm và viết lại mở đầu. */
  Opening = "opening",
  /** Script Doctor chấm và sửa cả truyện. */
  Doctor = "doctor",
  /** Lưu bản nháp vào cơ sở dữ liệu. */
  Saving = "saving",
}
