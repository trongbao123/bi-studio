/** Khoá prompt thuộc nhóm QC VLM; giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum QcPromptKey {
  /** Bối cảnh QC bản xuất radio cho lần dựng đầu và khi chấm lại. */
  RadioContext = "qc.radio_context",
  /** Prompt hỏi VLM về một cụm khung hình liên tiếp của cửa sổ QC; template gửi qua jobs.json. */
  Chunk = "qc.chunk",
}
