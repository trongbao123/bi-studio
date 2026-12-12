// doctorscore:<chapterId>[+<chapterId>…] — chỉ chấm Script Doctor truyện chuyện đời đã viết (không chạy Architect, không sửa truyện).
const DOCTOR_SCORE_PREFIX = "doctorscore:";
/** Khoá cache Actions không nhận dấu phẩy nên `+` là dấu ngăn chính; vẫn nhận "," khi chạy tay. */
const ID_SEPARATOR = /[+,]/;

/** `doctorscore:38+33` → [38, 33] (bỏ trùng); ném lỗi khi thiếu id hoặc có id không phải số nguyên dương. */
export function parseDoctorScoreArg(arg: string): number[] {
  const parts = arg.startsWith(DOCTOR_SCORE_PREFIX) ? arg.slice(DOCTOR_SCORE_PREFIX.length).split(ID_SEPARATOR) : [];
  const ids = parts.map((part) => (/^\d+$/.test(part) ? Number(part) : 0));
  if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) throw new Error(`Lệnh doctorscore sai: "${arg}" (cần doctorscore:<id chương>[+<id>…]).`);
  return [...new Set(ids)];
}
