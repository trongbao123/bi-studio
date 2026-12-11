import { describe, expect, it } from "vitest";
import { aiUnavailableKind, GEMINI_STAGE, KAGGLE_FAILURE_REASONS, KAGGLE_STAGE, onlyInfrastructureFailures } from "./qc-infra-failure";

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

describe("aiUnavailableKind", () => {
  it("mọi cửa sổ hết hạn mức (trần hoặc bọc giai đoạn Gemini) → quota", () => {
    expect(aiUnavailableKind([failure("hết hạn mức QC"), failure(`${GEMINI_STAGE} · hết hạn mức QC`)])).toBe("quota");
  });

  it("lẫn lý do hạ tầng khác → infrastructure", () => {
    expect(aiUnavailableKind([failure("hết hạn mức QC"), failure("mất kết nối tạm thời")])).toBe("infrastructure");
  });

  it("lỗi nội dung/dựng, hoặc không có cửa sổ lỗi → undefined (không phải AI hết quota)", () => {
    expect(aiUnavailableKind([failure("hết hạn mức QC"), failure("biên bản QC sai định dạng")])).toBeUndefined();
    expect(aiUnavailableKind([])).toBeUndefined();
  });
});

describe("engine Kaggle", () => {
  const kaggle = (cause: string) => failure(`${KAGGLE_STAGE} · ${cause}`);

  it.each(Object.values(KAGGLE_FAILURE_REASONS))("%s là hạ tầng, không phải lỗi nội dung → aiUnavailable kaggle", (cause) => {
    expect(onlyInfrastructureFailures([kaggle(cause)])).toBe(true);
    expect(aiUnavailableKind([kaggle(cause), kaggle(KAGGLE_FAILURE_REASONS.queueTimeout)])).toBe("kaggle");
  });

  it("lẫn Kaggle và lý do hạ tầng khác → infrastructure; lý do lạ ở giai đoạn Kaggle → không phải hạ tầng", () => {
    expect(aiUnavailableKind([kaggle(KAGGLE_FAILURE_REASONS.kernelFailed), failure("hết hạn mức QC")])).toBe("infrastructure");
    expect(onlyInfrastructureFailures([kaggle("biên bản QC sai định dạng")])).toBe(false);
  });
});
