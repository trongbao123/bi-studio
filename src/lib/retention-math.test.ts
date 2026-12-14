import { describe, expect, it } from "vitest";
import { retentionPercentAt } from "./retention-math";

const SECONDS_PER_MINUTE = 60;
const MINUTE_2_SECONDS = 2 * SECONDS_PER_MINUTE;

const AC_CURVE = [
  { ratio: 0, watch: 1, relative: 0.5 },
  { ratio: 0.01, watch: 1, relative: 0.5 },
  { ratio: 0.02, watch: 0.5, relative: 0.5 },
];
const WIDE_CURVE = [...AC_CURVE, { ratio: 0.03, watch: 0.4, relative: 0.5 }];

describe("retentionPercentAt", () => {
  it("AC-5: nội suy tuyến tính giữa hai điểm kề (ratio 0.025 giữa 0.02 và 0.03 → 45)", () => {
    expect(retentionPercentAt(WIDE_CURVE, MINUTE_2_SECONDS, 80 * SECONDS_PER_MINUTE)).toBe(45);
  });

  it("AC-5: video 160 phút ra 88, không phải 100 của điểm ratio 0", () => {
    expect(retentionPercentAt(AC_CURVE, MINUTE_2_SECONDS, 160 * SECONDS_PER_MINUTE)).toBe(88);
  });

  it("AC-5: video 300 phút, mốc nằm giữa điểm ratio 0 và điểm đầu có ratio > 0 thì null, không nội suy với ratio 0", () => {
    expect(retentionPercentAt(AC_CURVE, MINUTE_2_SECONDS, 300 * SECONDS_PER_MINUTE)).toBeNull();
  });

  it("AC-5: đường cong AC + video 80 phút: mốc nằm sau điểm cuối thì null, không ngoại suy", () => {
    expect(retentionPercentAt(AC_CURVE, MINUTE_2_SECONDS, 80 * SECONDS_PER_MINUTE)).toBeNull();
  });

  it("đúng một điểm đo thì lấy giá trị điểm đó (ratio 0.02 → 50)", () => {
    expect(retentionPercentAt(AC_CURVE, MINUTE_2_SECONDS, 100 * SECONDS_PER_MINUTE)).toBe(50);
  });

  it("mốc trước điểm đầu của đường cong (điểm đầu ratio > 0) thì null", () => {
    const lateStart = [{ ratio: 0.05, watch: 0.8, relative: 0.5 }, { ratio: 0.1, watch: 0.6, relative: 0.5 }];

    expect(retentionPercentAt(lateStart, MINUTE_2_SECONDS, 80 * SECONDS_PER_MINUTE)).toBeNull();
  });

  it("video ngắn hơn hoặc bằng mốc thì null", () => {
    expect(retentionPercentAt(WIDE_CURVE, MINUTE_2_SECONDS, MINUTE_2_SECONDS)).toBeNull();
    expect(retentionPercentAt(WIDE_CURVE, MINUTE_2_SECONDS, SECONDS_PER_MINUTE)).toBeNull();
  });

  it("đường cong rỗng thì null", () => {
    expect(retentionPercentAt([], MINUTE_2_SECONDS, 80 * SECONDS_PER_MINUTE)).toBeNull();
  });

  it("đường cong chưa sắp xếp cho cùng kết quả như đã sắp xếp", () => {
    const shuffled = [WIDE_CURVE[3], WIDE_CURVE[0], WIDE_CURVE[2], WIDE_CURVE[1]];

    expect(retentionPercentAt(shuffled, MINUTE_2_SECONDS, 80 * SECONDS_PER_MINUTE)).toBe(45);
  });

  it("không ghi vào đường cong truyền vào", () => {
    const shuffled = [WIDE_CURVE[3], WIDE_CURVE[0]];
    const before = [...shuffled];
    retentionPercentAt(shuffled, MINUTE_2_SECONDS, 80 * SECONDS_PER_MINUTE);

    expect(shuffled).toEqual(before);
  });
});
