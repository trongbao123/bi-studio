/** Điểm ưu tiên của từng loại việc cần sửa, dùng để chọn phần sửa trước. */
export enum LifeDoctorTaskWeight {
  /** Góp ý theo đoạn hoặc chỗ lệch hồ sơ. */
  Note = 1,
  /** Nhận xét mức major. */
  Major = 2,
  /** Nhận xét mức critical. */
  Critical = 3,
}
