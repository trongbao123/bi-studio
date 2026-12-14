/** Khoá prompt thuộc nhóm QC VLM; giá trị là tên khoá không kèm tiền tố `prompt:`. */
export enum QcPromptKey {
  /** Prompt hỏi VLM về một cụm khung hình liên tiếp của cửa sổ QC; template gửi qua jobs.json. */
  Chunk = "qc.chunk",
}
