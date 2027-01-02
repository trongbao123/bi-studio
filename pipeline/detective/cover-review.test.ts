import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewCover } from "./cover-review";
import { writeCopy, type CopyRequest, type EpisodeCopy } from "./episode-copy";

vi.mock("@/lib/prompts/store", () => ({ promptText: (key: string, vars: object = {}) => `${key} ${JSON.stringify(vars)}` }));

const marks = [1, 2, 3, 4, 5].map((section) => ({ section, start: (section - 1) * 60 }));
const cast = { an: { ta: "Cô An", ve: {} }, binh: { ta: "Ông Bình", ve: {} } } as unknown as CopyRequest["cast"];
const copyWith = (chu: string): EpisodeCopy => ({
  loai: "tieu_thuyet", nguon: "Tên Truyện của Nhà Văn", tieuDe: "Tên Truyện: căn phòng khóa trái, hung thủ ra bằng đường nào?",
  gioiThieu: "a".repeat(200), cauHoi: "Bạn nghi ai?",
  moc: marks.map(({ section }) => ({ doan: section, chu: `Đoạn ${section}` })), the: ["a", "b", "c", "d", "e"],
  bia: { chu, chuVang: chu.trim().split(" ").slice(-1).join(""), nhan: "PHÒNG KHÓA KÍN", nen: "phong_ngu", nguoi: { ai: "an", cam: "so" }, deDoa: { kieu: "bong", ma: "binh" } },
});
const wrong = copyWith("AI GIẾT CÔ AN?");
const right = copyWith("HUNG THỦ ĐÂU?");
const matching = { nguoiXemTin: "có kẻ tấn công cô An", kichBanNoi: "đúng vậy", khop: true, loLoiGiai: false, sua: "" };
const clean = { tieuDe: matching, chuBia: matching, nhan: matching, hinh: matching };
const survived = { ...clean, chuBia: { ...matching, nguoiXemTin: "cô An đã chết", kichBanNoi: "cô An không chết", khop: false } };
const spoiled = { ...clean, hinh: { ...matching, nguoiXemTin: "ông Bình là hung thủ", loLoiGiai: true, sua: "Đổi hình." } };

const generateJson = vi.fn();
const request = (): CopyRequest => ({ ai: { generateJson } as unknown as CopyRequest["ai"], script: "Cô An tỉnh lại.", headings: ["Mở cửa"], marks, cast });
const promptOf = (call: number): string => generateJson.mock.calls[call][0].prompt;

describe("đối chiếu ảnh bìa với tiêu đề và kịch bản", () => {
  beforeEach(() => {
    generateJson.mockReset();
  });

  it("bìa nói sai truyện thì bị trả lại kèm lý do, bản sửa mới được dùng", async () => {
    generateJson.mockResolvedValueOnce(wrong).mockResolvedValueOnce(survived).mockResolvedValueOnce(right).mockResolvedValueOnce(clean);

    expect((await writeCopy(request())).bia.chu).toBe("HUNG THỦ ĐÂU?");
    expect(promptOf(2)).toContain("cô An không chết");
  });

  it("hình đúng sự thật nhưng lộ hung thủ vẫn bị trả lại, nêu đúng chỗ", async () => {
    generateJson.mockResolvedValueOnce(wrong).mockResolvedValueOnce(spoiled).mockResolvedValueOnce(right).mockResolvedValueOnce(clean);

    expect((await writeCopy(request())).bia.chu).toBe("HUNG THỦ ĐÂU?");
    expect(promptOf(2)).toContain("hình trên bìa: lộ lời giải");
  });

  it("vừa sai truyện vừa lộ lời giải thì lượt viết sau vẫn biết kịch bản nói gì", async () => {
    const both = { ...spoiled, hinh: { ...spoiled.hinh, khop: false, kichBanNoi: "ông Bình vô can" } };
    generateJson.mockResolvedValueOnce(wrong).mockResolvedValueOnce(both).mockResolvedValueOnce(right).mockResolvedValueOnce(clean);
    await writeCopy(request());

    expect(promptOf(2)).toContain("ông Bình vô can");
  });

  it("chữ bìa thừa khoảng trắng đã bị bác thì không được chấm lại lần tư", async () => {
    const answers = [copyWith("AI GIẾT CÔ AN? "), survived, copyWith("AI GIẾT CÔ AN? "), survived, copyWith("AI GIẾT CÔ AN? "), survived, clean];
    for (const answer of answers) {
      generateJson.mockResolvedValueOnce(answer);
    }

    await expect(writeCopy(request())).rejects.toThrow("cô An không chết");
  });

  it("bìa khớp truyện thì nhận ngay, không bắt viết lại", async () => {
    generateJson.mockResolvedValueOnce(right).mockResolvedValueOnce(clean);

    expect(await writeCopy(request())).toEqual(right);
    expect(generateJson).toHaveBeenCalledTimes(2);
  });

  it("lượt đối chiếu thấy đủ tiêu đề, chữ bìa, nhãn, tên nhân vật và kịch bản", async () => {
    generateJson.mockResolvedValueOnce(right).mockResolvedValueOnce(clean);
    await writeCopy(request());

    for (const piece of [right.tieuDe, "HUNG THỦ ĐÂU?", "Cô An", "PHÒNG KHÓA KÍN", "Ông Bình", "không rõ mặt", "Cô An tỉnh lại."]) {
      expect(promptOf(1)).toContain(piece);
    }
  });

  it("AI chỉ được mời chọn đồ vật không in sẵn chữ", async () => {
    generateJson.mockResolvedValueOnce(right).mockResolvedValueOnce(clean);
    await writeCopy(request());

    expect(promptOf(0)).toContain("chia_khoa");
    expect(promptOf(0)).not.toMatch(/danh_thiep|mau_bao|dau_ban_an|buu_thiep/);
  });

  it("đe doạ là đồ vật thì lượt đối chiếu thấy tên đồ vật", async () => {
    const withObject = { ...right, bia: { ...right.bia, deDoa: { kieu: "do_vat", ma: "chia_khoa" } } };
    generateJson.mockResolvedValueOnce(withObject).mockResolvedValueOnce(clean);
    await writeCopy(request());

    expect(promptOf(1)).toContain("chia_khoa");
    expect(promptOf(1)).not.toContain("không rõ mặt");
  });

  it("sai khuôn thì sửa khuôn trước, chưa tốn lượt đối chiếu", async () => {
    generateJson.mockResolvedValueOnce({ ...right, cauHoi: "" }).mockResolvedValueOnce(right).mockResolvedValueOnce(clean);
    await writeCopy(request());

    expect(generateJson).toHaveBeenCalledTimes(3);
  });

  it("sửa hết lượt vẫn sai thì báo hỏng, không đưa bìa sai ra", async () => {
    generateJson.mockImplementation(async ({ prompt }: { prompt: string }) => (prompt.startsWith("detective.cover_review") ? survived : wrong));

    await expect(writeCopy(request())).rejects.toThrow("cô An không chết");
  });

  it("AC-6 [YC-1] lượt soát bìa dùng job khác job viết bộ chữ", async () => {
    generateJson.mockResolvedValueOnce(right).mockResolvedValueOnce(clean);

    await writeCopy(request());

    const [[written], [reviewed]] = generateJson.mock.calls;
    expect(reviewed.job).not.toBe(written.job);
  });

  it("AC-1 [YC-1] bộ chữ khớp tiêu đề thì không có lỗi nào", async () => {
    generateJson.mockResolvedValueOnce(clean);
    const { ai, script, cast } = request();

    const problems = await reviewCover({ ai, script, sections: "", cast, copy: right });

    expect(problems).toEqual([]);
  });
});
