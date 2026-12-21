import { describe, expect, it } from "vitest";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { StripState } from "../timeline/enums/StripState.enum";
import { WorkbenchTone } from "./enums/WorkbenchTone.enum";
import { describeStatusStrip, type StatusStripInput } from "./status-strip";

const STEPS = [{ label: "Viết truyện", state: StripState.Done }, { label: "Vẽ ảnh", state: StripState.Run }];

/** Đầu vào nền: không có gì đáng báo. */
function input(overrides: Partial<StatusStripInput>): StatusStripInput {
  return {
    steps: STEPS, runningLine: null, runningFraction: null, isLive: false, hasExportChanges: false, actionOk: null, job: null, lockedReason: null, editRestriction: null,
    retell: { cueCount: 0, segmentIndexes: [] }, failureText: null, actionError: null, ...overrides,
  };
}

describe("describeStatusStrip", () => {
  it("AC-22 không có gì đáng báo -> không dải", () => {
    expect(describeStatusStrip(input({}))).toEqual({ tone: null, steps: null, message: "", fraction: null });
  });

  it("AC-22 đang dựng -> xanh, kèm sáu bước, dòng tiến độ và tỉ lệ", () => {
    const view = describeStatusStrip(input({ isLive: true, runningLine: "Đang vẽ ảnh đoạn 14", runningFraction: 0.59 }));

    expect(view).toEqual({ tone: WorkbenchTone.Run, steps: STEPS, message: "Đang vẽ ảnh đoạn 14", fraction: 0.59 });
  });

  it("AC-22 video không còn đang dựng thì bỏ dòng tiến độ cũ", () => {
    expect(describeStatusStrip(input({ isLive: false, runningLine: "Đang vẽ ảnh", runningFraction: 0.5 })).tone).toBeNull();
  });

  it("AC-25 lượt xuất đang chạy -> xanh, ghi bản N", () => {
    const job = { status: RadioJobStatus.Running, revision: 7, summary: null };

    expect(describeStatusStrip(input({ job }))).toMatchObject({ tone: WorkbenchTone.Run, message: "Đang xuất video · bản 7" });
    expect(describeStatusStrip(input({ job: { ...job, summary: "Ghép cảnh 3/22" } })).message).toBe("Ghép cảnh 3/22 · bản 7");
  });

  it("lượt xuất lỗi mà còn thay đổi chưa xuất -> đỏ", () => {
    const job = { status: RadioJobStatus.Failed, revision: 7, summary: null };

    expect(describeStatusStrip(input({ job, hasExportChanges: true }))).toMatchObject({ tone: WorkbenchTone.Bad, message: "Xuất video thất bại · bản 7" });
    expect(describeStatusStrip(input({ job, hasExportChanges: false })).tone).toBeNull();
  });

  it("AC-41 lỗi thao tác thắng mọi thứ và giữ chữ lỗi", () => {
    const view = describeStatusStrip(input({ actionError: "Bản nháp đã thay đổi.", isLive: true, runningLine: "x", failureText: "y" }));

    expect(view).toMatchObject({ tone: WorkbenchTone.Bad, message: "Bản nháp đã thay đổi.", steps: null });
  });

  it("AC-25 thao tác thành công -> báo tone xong kèm câu thành công, sau lỗi thao tác", () => {
    expect(describeStatusStrip(input({ actionOk: "Đã xếp hàng xuất video." }))).toEqual({ tone: WorkbenchTone.Done, steps: null, message: "Đã xếp hàng xuất video.", fraction: null });
    expect(describeStatusStrip(input({ actionOk: "ok", actionError: "lỗi" })).message).toBe("lỗi");
  });

  it("BR-W6 dựng lỗi -> đỏ, vẫn kèm sáu bước để thấy bước hỏng", () => {
    const view = describeStatusStrip(input({ failureText: "Hết hạn mức vẽ ảnh." }));

    expect(view).toMatchObject({ tone: WorkbenchTone.Bad, steps: STEPS, message: "Hết hạn mức vẽ ảnh." });
  });

  it("BR-W5 nút bị khoá -> cam, nêu lý do và các câu cần đọc lại", () => {
    const view = describeStatusStrip(input({
      lockedReason: "Xuất video để áp dụng chỉnh sửa trước khi duyệt.", retell: { cueCount: 3, segmentIndexes: [8, 14] },
    }));

    expect(view.tone).toBe(WorkbenchTone.Warn);
    expect(view.message).toBe("Xuất video để áp dụng chỉnh sửa trước khi duyệt. Có 3 câu cần đọc lại, ở đoạn 9 và đoạn 15.");
  });

  it("hạn chế sửa được báo cam; nhiều đoạn thì rút gọn", () => {
    const restricted = describeStatusStrip(input({ editRestriction: "Video thiếu timeline khớp bản xuất." }));
    expect(restricted).toMatchObject({ tone: WorkbenchTone.Warn, message: "Video thiếu timeline khớp bản xuất." });

    const many = describeStatusStrip(input({ retell: { cueCount: 9, segmentIndexes: [0, 1, 2, 3] } }));
    expect(many.message).toBe("Có 9 câu cần đọc lại, ở đoạn 1, đoạn 2, đoạn 3 và 1 đoạn khác.");
  });

  it("đoạn cần đọc lại mà không có câu theo thời gian -> đếm theo đoạn", () => {
    const view = describeStatusStrip(input({ retell: { cueCount: 0, segmentIndexes: [4] } }));

    expect(view.message).toBe("Có 1 đoạn cần đọc lại, ở đoạn 5.");
  });
});
