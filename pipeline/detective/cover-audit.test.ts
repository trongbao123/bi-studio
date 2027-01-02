import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditCover, AuditResult } from "./cover-audit";
import type { CopyRequest, EpisodeCopy } from "./episode-copy";

const desk = vi.hoisted(() => ({ saveAuditMark: vi.fn(), replaceCover: vi.fn() }));
const files = vi.hoisted(() => ({ loadEpisode: vi.fn(), drawCover: vi.fn() }));
const announceOwner = vi.hoisted(() => vi.fn());
const generateJson = vi.hoisted(() => vi.fn());
const prompts = vi.hoisted(() => ({ version: "bản 1" }));

vi.mock("./cover-audit-desk", () => desk);
vi.mock("./cover-audit-files", () => files);
vi.mock("./owner-notice", async (importOriginal) => ({ ...(await importOriginal<object>()), announceOwner }));
vi.mock("@/lib/prompts/store", () => ({
  promptText: (key: string, vars: object) => `${key} ${JSON.stringify(vars)}`,
  promptSource: (key: string) => `${key} ${prompts.version}`,
}));

const marks = [1, 2, 3, 4, 5].map((section) => ({ section, start: (section - 1) * 60 }));
const cast = { an: { ta: "Cô An", ve: {} }, binh: { ta: "Ông Bình", ve: {} } } as unknown as CopyRequest["cast"];
const title = "Tên Truyện: xác chết tự lên giường trong phòng khóa trái";
const copyWith = (chu: string, tieuDe = title): EpisodeCopy => ({
  loai: "tieu_thuyet", nguon: "Tên Truyện của Nhà Văn", tieuDe, gioiThieu: "a".repeat(200), cauHoi: "Bạn nghi ai?",
  moc: marks.map(({ section }) => ({ doan: section, chu: `Đoạn ${section}` })), the: ["a", "b", "c", "d", "e"],
  bia: { chu, chuVang: chu.split(" ").slice(-1).join(""), nhan: "PHÒNG KHÓA KÍN", nen: "phong_ngu", nguoi: { ai: "an", cam: "so" }, deDoa: { kieu: "bong", ma: "binh" } },
});
const old = copyWith("AN ĐẤU BÌNH");
const fresh = copyWith("XÁC TỰ LÊN GIƯỜNG", "Một tiêu đề khác mà máy viết lại đưa ra cho đủ dài nhé");
const matching = { nguoiXemTin: "có xác chết", kichBanNoi: "đúng vậy", khop: true, loLoiGiai: false, sua: "" };
const clean = { tieuDe: matching, chuBia: matching, nhan: matching, hinh: matching };
const offTopic = { ...clean, chuBia: { ...matching, khop: false, sua: "Nói cùng chi tiết với tiêu đề." } };

const pending = { videoId: 42, title, script: "Cô An tỉnh lại.", thumbnailId: 100 };
const ai = { generateJson } as unknown as CopyRequest["ai"];
const audit = (mark?: object, thumbnailId = pending.thumbnailId) => auditCover({ pending: { ...pending, thumbnailId, mark } as Parameters<typeof auditCover>[0]["pending"], ai });
const savedMark = () => desk.saveAuditMark.mock.calls.at(-1)?.[0].mark;

describe("soát và tự sửa bìa của tập chờ duyệt", () => {
  beforeEach(() => {
    prompts.version = "bản 1";
    generateJson.mockReset();
    announceOwner.mockReset();
    desk.saveAuditMark.mockReset().mockResolvedValue(undefined);
    desk.replaceCover.mockReset().mockResolvedValue(true);
    files.loadEpisode.mockReset().mockResolvedValue({ key: "k", headings: ["Mở cửa"], marks, narration: "Cô An tỉnh lại.", cast, copy: old });
    files.drawCover.mockReset().mockResolvedValue({ name: "detective-thumbnail-ab.jpg", id: 200 });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("bìa đạt thì để yên, ghi dấu; lượt sau không tốn AI", async () => {
    generateJson.mockResolvedValueOnce(clean);

    await expect(audit()).resolves.toBe(AuditResult.Passed);
    const mark = savedMark();
    await expect(audit(mark)).resolves.toBe(AuditResult.Skipped);

    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(files.loadEpisode).toHaveBeenCalledTimes(1);
    expect(files.drawCover).not.toHaveBeenCalled();
    expect(announceOwner).not.toHaveBeenCalled();
  });

  it("đổi lời nhắc thì soát lại bộ chữ đã đạt", async () => {
    generateJson.mockResolvedValue(clean);
    await audit();
    const mark = savedMark();
    prompts.version = "bản 2";

    await expect(audit(mark)).resolves.toBe(AuditResult.Passed);
  });

  it("bìa lệch tiêu đề thì chỉ vẽ lại bìa, giữ nguyên tiêu đề, rồi nhắn đã đổi bìa", async () => {
    generateJson.mockResolvedValueOnce(offTopic).mockResolvedValueOnce(fresh).mockResolvedValueOnce(clean);

    await expect(audit()).resolves.toBe(AuditResult.Replaced);

    expect(files.drawCover).toHaveBeenCalledWith(expect.objectContaining({ bia: fresh.bia }));
    const [[replacement]] = desk.replaceCover.mock.calls;
    expect(replacement).toMatchObject({ videoId: 42, thumbnailId: 100, title, assetName: "detective-thumbnail-ab.jpg", assetId: 200 });
    expect(replacement.newTitle).toBeUndefined();
    expect(replacement.mark.cover).toEqual(fresh.bia);
    expect(announceOwner).toHaveBeenCalledWith(expect.objectContaining({ videoId: 42, title }));
    await expect(audit(replacement.mark, 200)).resolves.toBe(AuditResult.Skipped);
  });

  it("lượt soát dùng job khác lượt viết lại", async () => {
    generateJson.mockResolvedValueOnce(offTopic).mockResolvedValueOnce(fresh).mockResolvedValueOnce(clean);

    await audit();

    const jobs = generateJson.mock.calls.map(([call]) => call.job);
    expect(jobs).toEqual(["fact-check", "seo", "fact-check"]);
  });

  it("chủ kênh bấm đăng giữa chừng thì bỏ kết quả, không nhắn", async () => {
    generateJson.mockResolvedValueOnce(offTopic).mockResolvedValueOnce(fresh).mockResolvedValueOnce(clean);
    desk.replaceCover.mockResolvedValue(false);

    await expect(audit()).resolves.toBe(AuditResult.Dropped);

    expect(announceOwner).not.toHaveBeenCalled();
  });

  it("vẽ hỏng thì không đụng video, ghi số lần thử và dừng sau ba lần", async () => {
    files.loadEpisode.mockRejectedValue(new Error("thiếu file"));

    await expect(audit()).resolves.toBe(AuditResult.Failed);
    await expect(audit(savedMark())).resolves.toBe(AuditResult.Failed);
    await expect(audit(savedMark())).resolves.toBe(AuditResult.Failed);
    expect(savedMark().attempts).toBe(3);
    await expect(audit(savedMark())).resolves.toBe(AuditResult.Skipped);

    expect(desk.replaceCover).not.toHaveBeenCalled();
    expect(announceOwner).not.toHaveBeenCalled();
  });
});
