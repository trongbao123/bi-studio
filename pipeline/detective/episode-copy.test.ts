import { describe, expect, it, vi } from "vitest";
import { askUntilValid } from "./ask-until-valid";
import { copyProblems, copySchema, describeEpisode, shortenCover, type EpisodeCopy, type EpisodeCover } from "./episode-copy";

const marks = [1, 2, 3, 4, 5].map((section) => ({ section, start: (section - 1) * 60 }));
const cast = { nguoi_dan: { ta: "Người dẫn", ve: {} }, an: { ta: "An", ve: {} }, binh: { ta: "Bình", ve: {} } } as unknown as Parameters<typeof copyProblems>[1]["cast"];
const copyWith = (patch: Partial<EpisodeCopy> = {}): EpisodeCopy => ({
  loai: "tieu_thuyet", nguon: "Tên Truyện của Nhà Văn (1907)",
  tieuDe: "Tên Truyện: căn phòng khóa trái, hung thủ ra bằng đường nào?", gioiThieu: "a".repeat(200), cauHoi: "Bạn nghi ai?",
  moc: marks.map(({ section }) => ({ doan: section, chu: `Đoạn ${section}` })), the: ["a", "b", "c", "d", "e"],
  bia: { chu: "HUNG THỦ BỐC HƠI", chuVang: "BỐC HƠI", nhan: "SHERLOCK HOLMES", nen: "phong_ngu", nguoi: { ai: "an", cam: "so" }, deDoa: { kieu: "bong", ma: "binh" } },
  ...patch,
});
const withCover = (patch: Partial<EpisodeCover>) => copyWith({ bia: { ...copyWith().bia, ...patch } });
const withHeadline = (chu: string) => withCover({ chu, chuVang: chu.split(" ").slice(-1).join("") });

describe("bộ chữ trinh thám", () => {
  it.each([
    ["tên truyện", "Con Chó Săn Của Dòng Họ Baskerville: dấu chân bên xác chết", "TRUYỆN KINH ĐIỂN"],
    ["tên nhân vật nổi tiếng", "Sherlock Holmes: dấu chân chó khổng lồ bên xác chết", "SHERLOCK HOLMES"],
  ])("tiêu đề tiểu thuyết có %s thì đạt", (_, tieuDe, nhan) => {
    const copy = { ...withCover({ nhan }), nguon: "Con Chó Săn Của Dòng Họ Baskerville của Arthur Conan Doyle", tieuDe };

    expect(copyProblems(copy, { marks, cast })).toEqual([]);
  });

  it.each([
    ["không có tên nào", "Một xác chết tự lên giường, căn phòng khóa kín", "ARSÈNE LUPIN"],
    ["chỉ có tên tác giả", "Maurice Leblanc: xác chết tự lên giường trong đêm", "MAURICE LEBLANC"],
    ["chỉ có nhãn chung", "Truyện kinh điển: xác chết tự lên giường trong đêm", "TRUYỆN KINH ĐIỂN"],
    ["chỉ lặp nhãn tả vụ án", "Một xác chết tự lên giường, căn phòng khóa kín", "PHÒNG KHÓA KÍN"],
  ])("tiêu đề tiểu thuyết %s thì bị trả lại", (_, tieuDe, nhan) => {
    const copy = { ...withCover({ nhan }), nguon: "Arsène Lupin Đối Đầu Herlock Sholmes của Maurice Leblanc", tieuDe };

    expect(copyProblems(copy, { marks, cast })).toEqual([expect.stringContaining("Arsène Lupin Đối Đầu Herlock Sholmes")]);
  });

  it.each([
    "Dấu Bộ Tứ (The Sign of the Four) của Arthur Conan Doyle",
    "Dấu Bộ Tứ (1890) của Arthur Conan Doyle",
    "“Dấu Bộ Tứ” của Arthur Conan Doyle",
    "Dấu Bộ Tứ, Arthur Conan Doyle",
  ])("nhận ra tên truyện trong nguồn ghi kiểu: %s", (nguon) => {
    const copy = { ...withCover({ nhan: "TRUYỆN KINH ĐIỂN" }), nguon, tieuDe: "Dấu Bộ Tứ: bốn chữ ký bên xác chết trong phòng khóa" };

    expect(copyProblems(copy, { marks, cast })).toEqual([]);
  });

  it("án có thật không cần tên truyện trong tiêu đề", () => {
    const copy = copyWith({ loai: "an_co_that", nguon: "", tieuDe: "Căn phòng khóa trái, hung thủ ra bằng đường nào?" });

    expect(copyProblems(copy, { marks, cast })).toEqual([]);
  });

  it("chữ bìa dài hơn mức gợi ý một chút vẫn đạt", () => {
    expect(copyProblems(withHeadline("AI ĐÃ KHÓA CỬA PHÒNG?"), { marks, cast })).toEqual([]);
  });

  it("chữ bìa quá dài thì báo kèm số ký tự đang có", () => {
    const headline = "HUNG THỦ BỐC HƠI KHỎI CĂN PHÒNG";

    expect(copyProblems(withHeadline(headline), { marks, cast })).toEqual([expect.stringContaining(`đang ${headline.length}`)]);
  });

  it("rút chữ bìa ở ranh giới từ nên không còn lỗi", () => {
    const shortened = shortenCover(withHeadline("HUNG THỦ BỐC HƠI KHỎI CĂN PHÒNG"));

    expect(shortened.bia).toMatchObject({ chu: "HUNG THỦ BỐC HƠI KHỎI", chuVang: "KHỎI" });
    expect(copyProblems(shortened, { marks, cast })).toEqual([]);
  });

  it("chữ lớn không phải rút thì phần chữ vàng giữ nguyên", () => {
    expect(shortenCover(copyWith()).bia.chuVang).toBe("BỐC HƠI");
  });

  it("đe doạ là đồ vật có trong kho thì đạt", () => {
    expect(copyProblems(withCover({ deDoa: { kieu: "do_vat", ma: "chia_khoa" } }), { marks, cast })).toEqual([]);
  });

  it.each<[string, Partial<EpisodeCover>]>([
    ["chuVang", { chuVang: "HUNG THỦ" }],
    ["chuVang", { chuVang: "ỐC HƠI" }],
    ["chuVang", { chuVang: " " }],
    ["chuVang", { chuVang: "HUNG THỦ BỐC HƠI" }],
    ["nhãn", { nhan: "   " }],
    ["cảm xúc", { nguoi: { ai: "an", cam: "cuoi" } }],
    ["người dẫn chuyện", { nguoi: { ai: "nguoi_dan", cam: "so" } }],
    ["người dẫn chuyện", { deDoa: { kieu: "bong", ma: "nguoi_dan" } }],
    ["không có mã", { deDoa: { kieu: "do_vat", ma: "danh_thiep" } }],
    ["không có mã", { deDoa: { kieu: "do_vat", ma: "buu_thiep" } }],
    ["nhãn", { nhan: "SHERLOCK HOLMES VÀ WATSON" }],
    ["nền", { nen: "cung_trang" }],
    ["nhân vật", { nguoi: { ai: "la", cam: "so" } }],
    ["cảm xúc", { nguoi: { ai: "an", cam: "yeu" } }],
    ["không có mã", { deDoa: { kieu: "bong", ma: "chia_khoa" } }],
    ["không có mã", { deDoa: { kieu: "do_vat", ma: "binh" } }],
    ["người khác", { deDoa: { kieu: "bong", ma: "an" } }],
  ])("AC-3: bìa sai thì báo đúng chỗ: %s %j", (problem, patch) => {
    expect(copyProblems(withCover(patch), { marks, cast })).toEqual([expect.stringContaining(problem)]);
  });

  it("tiểu thuyết không bị ghi là án có thật", () => {
    const description = describeEpisode(copyWith(), marks);

    expect(description).not.toMatch(/có thật|vuancothat/);
    expect(description).toContain("Tên Truyện của Nhà Văn (1907)");
    expect(description).toContain("Kevin MacLeod");
  });

  it("án có thật giữ lời lưu ý", () => {
    expect(describeEpisode(copyWith({ loai: "an_co_that" }), marks)).toContain("Đây là án có thật");
  });

  it("thiếu loại truyện thì không nhận", () => {
    expect(copySchema.safeParse({ ...copyWith(), loai: undefined }).success).toBe(false);
  });
});

describe("askUntilValid", () => {
  const check = (answer: string) => (answer.length > 3 ? ["quá dài"] : []);

  it("hết lượt sửa thì dùng bản đã rút gọn", async () => {
    const ask = vi.fn(async () => "abcdef");

    expect(await askUntilValid({ label: "Chữ", ask, check, repair: (answer) => answer.slice(0, 3) })).toBe("abc");
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("bản rút gọn không khác gì bản đã bị bác thì không chấm lại để cầu may", async () => {
    const moody = vi.fn().mockResolvedValueOnce(["sai"]).mockResolvedValueOnce(["sai"]).mockResolvedValueOnce(["sai"]).mockResolvedValue([]);

    await expect(askUntilValid({ label: "Chữ", ask: async () => ({ chu: "abc" }), check: moody, repair: (answer) => ({ ...answer }) })).rejects.toThrow("sai");
    expect(moody).toHaveBeenCalledTimes(3);
  });

  it("lượt sau vẫn thấy lỗi của các lượt trước, không chỉ lượt vừa rồi", async () => {
    const ask = vi.fn(async (feedback: string) => feedback);
    const problems = vi.fn().mockResolvedValueOnce(["sai truyện"]).mockResolvedValueOnce(["quá dài"]).mockResolvedValue([]);
    await askUntilValid({ label: "Chữ", ask, check: problems });

    expect(ask.mock.calls[2][0]).toContain("quá dài");
    expect(ask.mock.calls[2][0]).toContain("Lỗi đã gặp ở các bản trước nữa, đừng lặp lại:\n- sai truyện");
  });

  it("rút gọn vẫn lỗi thì báo hỏng", async () => {
    await expect(askUntilValid({ label: "Chữ", ask: async () => "abcdef", check, repair: (answer) => answer })).rejects.toThrow("quá dài");
  });
});
