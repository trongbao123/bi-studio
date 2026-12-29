import { z } from "zod";
import sharedRoles from "../../ve2d/kho/vai-chung.json";

const MAX_NEW_MEMBERS = 24;
const HAIR_STYLES = ["re", "bui", "hoi", "bob", "phong", "ngan", "dai"] as const;
const HATS = ["phot", "qua_dua", "luoi_trai", "canh_sat", "lai_tau", "chuong", "nu", "yta", "toc_gia", "toc_gia_ls"] as const;
const BROW_RANGE = { min: 5, max: 11 } as const;
const FACE_RANGE = { min: 0.85, max: 1.15 } as const;
const HEIGHT_RANGE = { min: 0.8, max: 1.5 } as const;
const FACIAL_HAIR_MAX = 2;

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "màu phải dạng #rrggbb");
const flagSchema = z.union([z.literal(0), z.literal(1)]).optional();
const faceSchema = z.number().min(FACE_RANGE.min).max(FACE_RANGE.max);

/** Ngoại hình mà bộ vẽ hiểu; tên trường giữ như bộ vẽ đọc. */
const lookSchema = z.object({
  who: z.literal("ng").default("ng"),
  ao: colorSchema, khoac: colorSchema.optional(), gile: colorSchema.optional(), toc: colorSchema, da: colorSchema.optional(),
  quan: colorSchema.optional(), cv: colorSchema.optional(), tap: colorSchema.optional(), mauMu: colorSchema.optional(),
  iris: colorSchema.optional(), vo: colorSchema.optional(), mauRia: colorSchema.optional(),
  kieu: z.enum(HAIR_STYLES).optional(), mu: z.enum(HATS).optional(), ria: z.number().int().min(0).max(FACIAL_HAIR_MAX).optional(),
  kinh: flagSchema, nep: flagSchema, tu: flagSchema, thuoc: flagSchema, nu: flagSchema, mi: flagSchema, no: flagSchema, rau: flagSchema, cs: flagSchema, toa: flagSchema,
  mui: z.literal("dai").optional(), may: z.number().min(BROW_RANGE.min).max(BROW_RANGE.max).optional(),
  mat: z.tuple([faceSchema, faceSchema]).optional(), to: faceSchema.optional(),
  s: z.number().min(HEIGHT_RANGE.min).max(HEIGHT_RANGE.max).optional(),
});

const memberSchema = z.object({ khoa: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/, "khoá chỉ gồm chữ thường không dấu, số, gạch dưới"), ta: z.string().min(1), ve: lookSchema });

/** Dàn vai riêng của một tập do AI đặt. */
export const castSchema = z.object({ nhanVat: z.array(memberSchema) });

/** Ngoại hình của một nhân vật. */
export type CastLook = z.infer<typeof lookSchema>;

/** Một nhân vật trong danh sách AI trả về. */
export type CastMember = z.infer<typeof memberSchema>;

/** Dàn vai theo khoá: mô tả cho AI chọn cảnh và ngoại hình cho bộ vẽ. */
export type Cast = Readonly<Record<string, Pick<CastMember, "ta" | "ve">>>;

const lookOf = (role: { who: string }) => role as CastLook;

/**
 * Dàn vai dùng chung mọi tập: người dẫn, cảnh sát, quan tòa, người qua đường.
 * @returns các vai theo khoá
 */
export function sharedCast(): Cast {
  const entries = Object.entries(sharedRoles).map(([key, { ta, ve }]) => [key, { ta, ve: lookOf(ve) }] as const);

  return Object.fromEntries(entries);
}

function repeated(values: readonly string[]): string[] {
  const duplicates = values.filter((value, index) => values.indexOf(value) !== index);

  return [...new Set(duplicates)];
}

/**
 * Chấm dàn vai AI đặt: khoá không đè vai chung, không ai trùng hệt ngoại hình của nhau.
 * @param members - nhân vật riêng của tập
 * @returns các lỗi để AI sửa, rỗng khi đạt
 */
export function castProblems(members: readonly CastMember[]): string[] {
  const shared = sharedCast();
  const keys = members.map(({ khoa }) => khoa);
  const looks = members.map(({ ve }) => JSON.stringify(ve));
  const rules: [boolean, string][] = [
    [members.length === 0, "chưa có nhân vật nào của vụ án"],
    [members.length > MAX_NEW_MEMBERS, `quá ${MAX_NEW_MEMBERS} nhân vật`],
    [keys.some((key) => Object.hasOwn(shared, key)), `khoá trùng vai chung: ${keys.filter((key) => Object.hasOwn(shared, key)).join(", ")}`],
    [repeated(keys).length > 0, `khoá trùng nhau: ${repeated(keys).join(", ")}`],
    [repeated(looks).length > 0, "có hai nhân vật giống hệt nhau, đổi tóc, áo hoặc mũ"],
  ];

  return rules.flatMap(([failed, message]) => (failed ? [message] : []));
}
