import { describe, expect, it } from "vitest";
import { sceneProblems, type Caption, type Scene } from "./scene-rules";

const CAPTIONS: Caption[] = [
  { start: 0, end: 3, text: "Ông Wallace mở cửa." },
  { start: 3, end: 6, text: "Đồng hồ chỉ bảy giờ kém mười lăm." },
  { start: 6, end: 9, text: "Không một ai trả lời." },
];
const CAST = new Set(["wallace", "canh_sat"]);

const scene = (patch: Partial<Scene> = {}): Scene => ({ tu: 0, den: 2, nen: "bep", dem: false, can: false, nv: [], do: [], the: [], ...patch });
const problems = (scenes: Scene[]) => sceneProblems({ scenes, captions: CAPTIONS, range: { from: 0, to: 2 }, cast: CAST });

describe("sceneProblems", () => {
  it("chấp nhận cảnh phủ đủ lời", () => {
    expect(problems([scene({ nv: [{ ai: "wallace", cam: "nghi", dang: "mo_tay", noi: false, di: "", ngoi: false }], the: [{ chu: "Không một ai", dong: 2, do: true }] })])).toEqual([]);
  });

  it("báo dòng bị bỏ sót và dòng bị trùng", () => {
    expect(problems([scene({ den: 0 }), scene({ tu: 2 })]).join()).toContain("phải bắt đầu ở dòng 1");
    expect(problems([scene({ den: 1 })]).join()).toContain("còn thiếu từ dòng 2");
  });

  it("báo nhân vật, nền, đồ vật ngoài kho", () => {
    const report = problems([scene({ nen: "sao_hoa", nv: [{ ai: "holmes", noi: false, di: "", ngoi: false }], do: [{ ten: "ten_lua", dong: 0 }] })]).join();
    expect(report).toContain("sao_hoa");
    expect(report).toContain("holmes");
    expect(report).toContain("ten_lua");
  });

  it("báo thẻ chữ không lấy từ lời", () => {
    expect(problems([scene({ the: [{ chu: "Hung thủ là Parry", dong: 0, do: false }] })]).join()).toContain("không lấy từ lời");
  });

  it("báo đồng hồ thiếu giờ và cận mặt sai số người", () => {
    const report = problems([scene({ can: true, do: [{ ten: "dong_ho", dong: 1 }] })]).join();
    expect(report).toContain("giờ:phút");
    expect(report).toContain("cận mặt");
  });
});
