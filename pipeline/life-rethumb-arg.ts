const LIFE_THUMBS_PREFIX = "lifethumbs:";

/** Tham số lệnh `lifethumbs:<id>` (JOB_ARG của render.yml) → mã video; ném lỗi nếu không phải số nguyên dương. */
export function parseLifeThumbsArg(arg: string): number {
  const id = Number(arg.slice(LIFE_THUMBS_PREFIX.length));
  if (!arg.startsWith(LIFE_THUMBS_PREFIX) || !Number.isSafeInteger(id) || id < 1) throw new Error(`Lệnh lifethumbs sai: "${arg}" (cần lifethumbs:<id video>).`);
  return id;
}
