// Tham số lệnh theo danh sách chương chuyện đời đã viết:
// - doctorscore:<chapterId>[+<chapterId>…] — chỉ chấm Script Doctor (không chạy Architect, không sửa truyện);
// - doctorfix:<chapterId>[+<chapterId>…] — chạy lại vòng Doctor chấm → sửa toàn truyện trên bản nháp.
/** Khoá cache Actions không nhận dấu phẩy nên `+` là dấu ngăn chính; vẫn nhận "," khi chạy tay. */
const ID_SEPARATOR = /[+,]/;

/** Tách `<lệnh>:38+33` → [38, 33] (bỏ trùng); ném lỗi nêu đúng tên lệnh khi thiếu id hoặc có id không phải số nguyên dương. */
function parseChapterIdsArg(arg: string, command: string): number[] {
  const prefix = `${command}:`;
  const parts = arg.startsWith(prefix) ? arg.slice(prefix.length).split(ID_SEPARATOR) : [];
  const ids = parts.map((part) => (/^\d+$/.test(part) ? Number(part) : 0));
  if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) throw new Error(`Lệnh ${command} sai: "${arg}" (cần ${command}:<id chương>[+<id>…]).`);
  return [...new Set(ids)];
}

/** `doctorscore:38+33` → [38, 33]. */
export function parseDoctorScoreArg(arg: string): number[] {
  return parseChapterIdsArg(arg, "doctorscore");
}

/** `doctorfix:10108+10109` → [10108, 10109]. */
export function parseDoctorFixArg(arg: string): number[] {
  return parseChapterIdsArg(arg, "doctorfix");
}
