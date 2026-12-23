/** Lượt biên tập phân loại chuyện chuyển nhượng; giá trị là chữ trong prompt private. */
export enum TransferState {
  /** Đã công bố xong. */
  DONE = "da-xong",
  /** Tin đồn. */
  RUMOUR = "tin-don",
  /** Chưa rõ, hoặc không dẫn được câu trích. */
  UNCLEAR = "chua-ro",
  /** Không phải chuyển nhượng. */
  NONE = "khong-phai",
}
