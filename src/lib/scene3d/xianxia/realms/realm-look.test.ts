import { describe, expect, it } from "vitest";
import { GRADE } from "@/lib/scene3d/xianxia/grade";
import { BLOOM_SETTINGS } from "@/lib/scene3d/xianxia/post-fx";
import { CLOUD_PALETTE, cloneLook, freezeLook, isValidLook, mixLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { TIEN_CANH_LOOK } from "@/lib/scene3d/xianxia/realms/tien-canh-look";
import { MOON_DIRECTION } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const NUMERIC_TOLERANCE = 1e-9;
const UNIT_TOLERANCE = 1e-9;

const lookB: RealmLook = {
  veil: [0.5, 0.2, 0.1],
  veilRim: [0.9, 0.8, 0.3],
  keyLight: [1, 0, 0],
  exposure: 0.7,
  grade: { shadowTint: [0.1, 0.0, 0.0], highlightTint: [1.2, 1.0, 0.8], contrast: 1.2, saturation: 0.9, vignette: 0.4 },
  bloomStrength: 0.6,
  haze: 0.004,
  cast: { dragon: true, phoenix: false },
};


function flattenNumbers(look: RealmLook): number[] {
  return [...look.veil, ...look.veilRim, ...look.keyLight, look.exposure, ...look.grade.shadowTint, ...look.grade.highlightTint, look.grade.contrast, look.grade.saturation, look.grade.vignette, look.bloomStrength, look.haze];
}

function expectLookCloseTo(actual: RealmLook, expected: RealmLook): void {
  flattenNumbers(actual).forEach((value, index) => expect(Math.abs(value - flattenNumbers(expected)[index])).toBeLessThan(1e-2));
  expect(actual.cast).toEqual(expected.cast);
}

describe("TIEN_CANH_LOOK giữ đúng giá trị Tiên cảnh đang chạy", () => {
  it("grade, bloom, exposure, haze, màu mây, hướng đèn, nhân vật", () => {
    expect(TIEN_CANH_LOOK.grade).toEqual({ ...GRADE, shadowTint: [...GRADE.shadowTint], highlightTint: [...GRADE.highlightTint] });
    expect(TIEN_CANH_LOOK.bloomStrength).toBe(BLOOM_SETTINGS.strength);
    expect(TIEN_CANH_LOOK.exposure).toBe(1);
    expect(TIEN_CANH_LOOK.haze).toBe(0);
    expect([...TIEN_CANH_LOOK.veil]).toEqual([...CLOUD_PALETTE.body]);
    expect([...TIEN_CANH_LOOK.veilRim]).toEqual([...CLOUD_PALETTE.rim]);
    TIEN_CANH_LOOK.keyLight.forEach((value, axis) => expect(Math.abs(value - MOON_DIRECTION[axis])).toBeLessThan(1e-2));
    expect(TIEN_CANH_LOOK.cast).toEqual({ dragon: true, phoenix: true });
  });
});

describe("isValidLook", () => {
  it("nhận look Tiên cảnh và look B", () => {
    expect(isValidLook(TIEN_CANH_LOOK)).toBe(true);
    expect(isValidLook(lookB)).toBe(true);
  });

  it.each<[string, (look: RealmLook) => void]>([
    ["màu mây ngoài [0,1]", (look) => void ((look.veil as unknown as number[])[0] = 1.2)],
    ["màu viền mây âm", (look) => void ((look.veilRim as unknown as number[])[2] = -0.1)],
    ["hướng đèn không đơn vị", (look) => void (look.keyLight[1] = 3)],
    ["exposure quá thấp", (look) => void (look.exposure = 0.3)],
    ["exposure quá cao", (look) => void (look.exposure = 2.5)],
    ["bloom quá mạnh", (look) => void (look.bloomStrength = 2)],
    ["haze quá lớn", (look) => void (look.haze = 0.05)],
    ["haze âm", (look) => void (look.haze = -0.001)],
    ["không nhân vật nào hiện", (look) => void (look.cast = { dragon: false, phoenix: false })],
    ["giá trị NaN", (look) => void (look.exposure = Number.NaN)],
  ])("từ chối look có %s", (_name, corrupt) => {
    const look = cloneLook(TIEN_CANH_LOOK);
    corrupt(look);
    expect(isValidLook(look)).toBe(false);
  });
});

describe("mixLook", () => {
  it("w = 0 ra look A, w = 1 ra look B", () => {
    expectLookCloseTo(mixLook(TIEN_CANH_LOOK, lookB, 0, cloneLook(TIEN_CANH_LOOK)), TIEN_CANH_LOOK);
    expectLookCloseTo(mixLook(TIEN_CANH_LOOK, lookB, 1, cloneLook(TIEN_CANH_LOOK)), lookB);
  });

  it("w = 0,5 nội suy tuyến tính từng số", () => {
    const mixed = mixLook(TIEN_CANH_LOOK, lookB, 0.5, cloneLook(TIEN_CANH_LOOK));
    expect(mixed.exposure).toBeCloseTo((TIEN_CANH_LOOK.exposure + lookB.exposure) / 2, 12);
    expect(mixed.haze).toBeCloseTo(lookB.haze / 2, 12);
    expect(mixed.veil[0]).toBeCloseTo((TIEN_CANH_LOOK.veil[0] + lookB.veil[0]) / 2, 12);
    expect(mixed.grade.contrast).toBeCloseTo((TIEN_CANH_LOOK.grade.contrast + lookB.grade.contrast) / 2, 12);
    expect(mixed.grade.highlightTint[1]).toBeCloseTo((TIEN_CANH_LOOK.grade.highlightTint[1] + lookB.grade.highlightTint[1]) / 2, 12);
  });

  it("hướng đèn kết quả luôn có độ dài 1", () => {
    for (const w of [0, 0.2, 0.5, 0.8, 1]) {
      const [x, y, z] = mixLook(TIEN_CANH_LOOK, lookB, w, cloneLook(TIEN_CANH_LOOK)).keyLight;
      expect(Math.abs(Math.hypot(x, y, z) - 1)).toBeLessThan(UNIT_TOLERANCE);
    }
  });

  it("trả đúng object out và giữ nguyên các mảng con của out (không cấp phát)", () => {
    const out = cloneLook(TIEN_CANH_LOOK);
    const { veil, keyLight, grade, cast } = out;
    expect(mixLook(TIEN_CANH_LOOK, lookB, 0.3, out)).toBe(out);
    expect([out.veil, out.keyLight, out.grade, out.cast]).toEqual([veil, keyLight, grade, cast]);
    expect(out.veil).toBe(veil);
    expect(out.keyLight).toBe(keyLight);
    expect(out.grade).toBe(grade);
    expect(out.cast).toBe(cast);
  });

  it("nhân vật đổi đúng ở w = 0,5", () => {
    expect(mixLook(TIEN_CANH_LOOK, lookB, 0.49, cloneLook(TIEN_CANH_LOOK)).cast).toEqual(TIEN_CANH_LOOK.cast);
    expect(mixLook(TIEN_CANH_LOOK, lookB, 0.5, cloneLook(TIEN_CANH_LOOK)).cast).toEqual(lookB.cast);
  });

  it("hai hướng đèn đối nhau không ra NaN: lấy hướng của phía có trọng số lớn hơn", () => {
    const up: RealmLook = { ...cloneLook(TIEN_CANH_LOOK), keyLight: [0, 1, 0] };
    const down: RealmLook = { ...cloneLook(TIEN_CANH_LOOK), keyLight: [0, -1, 0] };
    const tie = mixLook(up, down, 0.5, cloneLook(TIEN_CANH_LOOK));
    expect(flattenNumbers(tie).every(Number.isFinite)).toBe(true);
    expect(tie.keyLight).toEqual([0, -1, 0]);
    const nearStart = mixLook(up, down, 0.4999999999, cloneLook(TIEN_CANH_LOOK));
    expect(nearStart.keyLight).toEqual([0, 1, 0]);
  });

  it("w ngoài [0,1] bị kẹp", () => {
    expectLookCloseTo(mixLook(TIEN_CANH_LOOK, lookB, 7, cloneLook(TIEN_CANH_LOOK)), lookB);
    expectLookCloseTo(mixLook(TIEN_CANH_LOOK, lookB, -3, cloneLook(TIEN_CANH_LOOK)), TIEN_CANH_LOOK);
  });

  it("sai số số học nhỏ", () => {
    const mixed = mixLook(TIEN_CANH_LOOK, TIEN_CANH_LOOK, 0.37, cloneLook(lookB));
    expect(Math.abs(mixed.exposure - TIEN_CANH_LOOK.exposure)).toBeLessThan(NUMERIC_TOLERANCE);
  });
});

describe("look hằng của cõi bị đóng băng sâu", () => {
  it("TIEN_CANH_LOOK không chung mảng với GRADE hay CLOUD_PALETTE", () => {
    expect(TIEN_CANH_LOOK.veil).not.toBe(CLOUD_PALETTE.body);
    expect(TIEN_CANH_LOOK.veilRim).not.toBe(CLOUD_PALETTE.rim);
    expect(TIEN_CANH_LOOK.grade.shadowTint).not.toBe(GRADE.shadowTint);
    expect(TIEN_CANH_LOOK.grade.highlightTint).not.toBe(GRADE.highlightTint);
  });

  it("ghi vào bất kỳ tầng nào của TIEN_CANH_LOOK đều ném lỗi", () => {
    expect(() => void (TIEN_CANH_LOOK.exposure = 2)).toThrow(TypeError);
    expect(() => void (TIEN_CANH_LOOK.grade.contrast = 2)).toThrow(TypeError);
    expect(() => void ((TIEN_CANH_LOOK.veil as unknown as number[])[0] = 0.9)).toThrow(TypeError);
    expect(() => void (TIEN_CANH_LOOK.keyLight[0] = 0.9)).toThrow(TypeError);
    expect(() => void (TIEN_CANH_LOOK.cast.dragon = false)).toThrow(TypeError);
  });

  it("mixLook ghi vào look hằng bị chặn, giá trị hằng giữ nguyên", () => {
    const before = structuredClone(TIEN_CANH_LOOK);
    expect(() => mixLook(TIEN_CANH_LOOK, lookB, 0.5, TIEN_CANH_LOOK)).toThrow(TypeError);
    expect(TIEN_CANH_LOOK).toEqual(before);
  });

  it("cloneLook trả bản sao ghi được, không đụng bản gốc; freezeLook chép rồi đóng băng", () => {
    const copy = cloneLook(TIEN_CANH_LOOK);
    copy.exposure = 1.5;
    expect(Object.isFrozen(copy)).toBe(false);
    expect(TIEN_CANH_LOOK.exposure).toBe(1);
    const source = cloneLook(lookB);
    const frozen = freezeLook(source);
    expect(Object.isFrozen(frozen.grade.shadowTint)).toBe(true);
    source.grade.contrast = 9;
    expect(frozen.grade.contrast).toBe(lookB.grade.contrast);
  });
});
