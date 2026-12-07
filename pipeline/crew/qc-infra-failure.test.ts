import { describe, expect, it } from "vitest";
import { GEMINI_STAGE, onlyInfrastructureFailures } from "./qc-infra-failure";

const failure = (reason: string) => ({ from: 0, to: 600, reason });

describe("onlyInfrastructureFailures", () => {
  it("lý do hạ tầng, trần hoặc bọc giai đoạn Gemini → true", () => {
    expect(onlyInfrastructureFailures([failure("hết hạn mức QC"), failure(`${GEMINI_STAGE} · xác thực Gemini thất bại`)])).toBe(true);
  });

  it("không có cửa sổ lỗi nào → false (không có gì để cho qua)", () => {
    expect(onlyInfrastructureFailures([])).toBe(false);
  });

  it("lỗi FFmpeg tạo proxy (dù cùng chữ 'hết thời gian xử lý'), biên bản sai định dạng, không nhận diện được → false", () => {
    expect(onlyInfrastructureFailures([failure("FFmpeg tạo proxy · hết thời gian xử lý")])).toBe(false);
    expect(onlyInfrastructureFailures([failure(`${GEMINI_STAGE} · biên bản QC sai định dạng`)])).toBe(false);
    expect(onlyInfrastructureFailures([failure(`${GEMINI_STAGE} · chưa nhận diện được nguyên nhân`)])).toBe(false);
  });

  it("một cửa sổ không phải hạ tầng làm cả lượt không được cho qua", () => {
    expect(onlyInfrastructureFailures([failure("hết hạn mức QC"), failure("biên bản QC sai định dạng")])).toBe(false);
  });
});
