/** Vai của một dòng cột chữ trong khung nhìn của sách. */
export enum BookFrameRole {
  /** Đoạn chứa trang trái của cặp đang hiện. */
  Primary = "primary",
  /** Đoạn thứ hai của cặp vắt qua ranh đoạn, chỉ hiện ở trang phải. */
  Tail = "tail",
  /** Đoạn kề dựng sẵn và ẩn, làm nguồn mặt trang khi lật. */
  Spare = "spare",
}
