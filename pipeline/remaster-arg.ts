const REMASTER_PREFIX = "remaster:";

/** Tham số lệnh `remaster:<id>` (JOB_ARG của render.yml) → mã video; ném lỗi nếu không phải số nguyên dương. */
export function parseRemasterArg(arg: string): number {
  const id = Number(arg.slice(REMASTER_PREFIX.length));
  if (!arg.startsWith(REMASTER_PREFIX) || !Number.isSafeInteger(id) || id < 1) throw new Error(`Lệnh remaster sai: "${arg}" (cần remaster:<id video>).`);
  return id;
}
