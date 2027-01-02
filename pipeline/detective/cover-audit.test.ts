import { beforeEach, describe, expect, it, vi } from "vitest";
import { CoverAuditOutcome } from "@/lib/detective/CoverAuditOutcome.enum";
import { auditCover } from "./cover-audit";
import { CoverRenderError } from "./cover-audit-policy";
import type { CopyRequest, EpisodeCopy } from "./episode-copy";
import { NoticeKind } from "./NoticeKind.enum";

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
    desk.saveAuditMark.mockReset().mockResolvedValue(true);
    desk.replaceCover.mockReset().mockResolvedValue(true);
    files.loadEpisode.mockReset().mockResolvedValue({ key: "k", headings: ["Mở cửa"], marks, narration: "Cô An tỉnh lại.", cast, copy: old });
    files.drawCover.mockReset().mockResolvedValue({ name: "detective-thumbnail-ab.jpg", id: 200 });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("AC-1 [YC-1] bìa đạt thì để yên, ghi dấu; lượt sau không tốn AI", async () => {
    generateJson.mockResolvedValueOnce(clean);

    await expect(audit()).resolves.toBe(CoverAuditOutcome.Passed);
    const mark = savedMark();
    await expect(audit(mark)).resolves.toBe(CoverAuditOutcome.Skipped);

    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(files.loadEpisode).toHaveBeenCalledTimes(1);
    expect(files.drawCover).not.toHaveBeenCalled();
    expect(announceOwner).not.toHaveBeenCalled();
  });

  it("AC-2 [YC-1] đổi lời nhắc thì soát lại bộ chữ đã đạt", async () => {
    generateJson.mockResolvedValue(clean);
    await audit();
    const mark = savedMark();
    prompts.version = "bản 2";

    await expect(audit(mark)).resolves.toBe(CoverAuditOutcome.Passed);
  });

  it("AC-3 AC-10 [YC-1] [YC-2] bìa lệch tiêu đề thì chỉ vẽ lại bìa, giữ nguyên tiêu đề, rồi nhắn đã đổi bìa", async () => {
    generateJson.mockResolvedValueOnce(offTopic).mockResolvedValueOnce(fresh).mockResolvedValueOnce(clean);

    await expect(audit()).resolves.toBe(CoverAuditOutcome.Replaced);

    expect(files.drawCover).toHaveBeenCalledWith(expect.objectContaining({ bia: fresh.bia }));
    const [[replacement]] = desk.replaceCover.mock.calls;
    expect(replacement).toMatchObject({ videoId: 42, thumbnailId: 100, title, assetId: 200 });
    expect(replacement).not.toHaveProperty("newTitle");
    expect(replacement.mark.cover).toEqual(fresh.bia);
    expect(announceOwner).toHaveBeenCalledWith(expect.objectContaining({ videoId: 42, title }));
    await expect(audit(replacement.mark, 200)).resolves.toBe(CoverAuditOutcome.Skipped);
  });

  it("AC-6 [YC-1] lượt soát dùng job khác lượt viết lại", async () => {
    generateJson.mockResolvedValueOnce(offTopic).mockResolvedValueOnce(fresh).mockResolvedValueOnce(clean);

    await audit();

    const jobs = generateJson.mock.calls.map(([call]) => call.job);
    expect(jobs).toEqual(["fact-check", "seo", "fact-check"]);
  });

  it("AC-4 [YC-1] chủ kênh bấm đăng giữa chừng thì bỏ kết quả, không nhắn", async () => {
    generateJson.mockResolvedValueOnce(offTopic).mockResolvedValueOnce(fresh).mockResolvedValueOnce(clean);
    desk.replaceCover.mockResolvedValue(false);

    await expect(audit()).resolves.toBe(CoverAuditOutcome.Dropped);

    expect(announceOwner).not.toHaveBeenCalled();
  });

  it("AC-5 [YC-1] lỗi tạm (mạng, release, hết lượt AI) không tính vào trần, lượt sau vẫn soát", async () => {
    files.loadEpisode.mockRejectedValue(new Error("release 502"));

    for (let run = 0; run < 4; run += 1) {
      await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.Failed);
    }
    files.loadEpisode.mockResolvedValue({ key: "k", headings: ["Mở cửa"], marks, narration: "Cô An tỉnh lại.", cast, copy: old });
    generateJson.mockResolvedValueOnce(clean);

    await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.Passed);
    expect(announceOwner).not.toHaveBeenCalled();
  });

  it("AC-5 [YC-1] vẽ hỏng ba lần thì nhắn đúng một tin rồi thôi, video giữ nguyên", async () => {
    generateJson.mockImplementation(async (request: { job: string }) => {
      const verdict = JSON.stringify(request).includes(fresh.bia.chu) ? clean : offTopic;

      return request.job === "seo" ? fresh : verdict;
    });
    files.drawCover.mockRejectedValue(new CoverRenderError());

    await expect(audit()).resolves.toBe(CoverAuditOutcome.Failed);
    await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.Failed);
    await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.NeedsOwner);
    expect(savedMark().attempts).toBe(3);
    await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.Skipped);

    expect(desk.replaceCover).not.toHaveBeenCalled();
    expect(announceOwner).toHaveBeenCalledTimes(1);
    expect(announceOwner).toHaveBeenCalledWith(expect.objectContaining({ kind: NoticeKind.CoverNeedsOwner }));
  });

  it("AC-5 [YC-1] viết lại ba lần vẫn lệch thì nhắn một tin, không soát lại nữa", async () => {
    generateJson.mockImplementation(async ({ job }) => (job === "seo" ? fresh : offTopic));

    await expect(audit()).resolves.toBe(CoverAuditOutcome.NeedsOwner);
    const calls = generateJson.mock.calls.length;
    await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.Skipped);

    expect(generateJson).toHaveBeenCalledTimes(calls);
    expect(desk.replaceCover).not.toHaveBeenCalled();
    expect(announceOwner).toHaveBeenCalledTimes(1);
    expect(announceOwner).toHaveBeenCalledWith(expect.objectContaining({ kind: NoticeKind.CoverNeedsOwner }));
  });

  it("AC-3 [YC-1] lượt soát chê chính tiêu đề thì nhắn một lần, không tự sửa", async () => {
    generateJson.mockResolvedValue({ ...clean, tieuDe: offTopic.chuBia });

    await expect(audit()).resolves.toBe(CoverAuditOutcome.NeedsOwner);
    await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.Skipped);

    expect(desk.replaceCover).not.toHaveBeenCalled();
    expect(files.drawCover).not.toHaveBeenCalled();
    expect(announceOwner).toHaveBeenCalledTimes(1);
    expect(announceOwner).toHaveBeenCalledWith(expect.objectContaining({ kind: NoticeKind.TitleNeedsOwner }));
  });

  it("AC-3 [YC-1] cả tiêu đề lẫn bìa bị chê thì chỉ thay bìa, tiêu đề để chủ kênh xem", async () => {
    const titleOnly = { ...clean, tieuDe: offTopic.chuBia };
    generateJson.mockResolvedValueOnce({ ...offTopic, tieuDe: offTopic.chuBia }).mockResolvedValueOnce(fresh).mockResolvedValueOnce(titleOnly);

    await expect(audit()).resolves.toBe(CoverAuditOutcome.Replaced);

    const kinds = announceOwner.mock.calls.map(([notice]) => notice.kind);
    expect(kinds).toEqual([NoticeKind.CoverChanged, NoticeKind.TitleNeedsOwner]);
  });

  it("AC-11 [YC-1] tập không có bộ chữ bìa đã cất thì ghi không đủ dữ liệu, không gọi AI, không nhắn", async () => {
    files.loadEpisode.mockResolvedValue(undefined);

    await expect(audit()).resolves.toBe(CoverAuditOutcome.InsufficientData);
    await expect(audit(savedMark())).resolves.toBe(CoverAuditOutcome.Skipped);

    expect(savedMark().attempts).toBe(0);
    expect(generateJson).not.toHaveBeenCalled();
    expect(announceOwner).not.toHaveBeenCalled();
  });

  it("AC-2 [YC-1] soát theo tiêu đề đang ở hàng, không theo tiêu đề trong file", async () => {
    const fileTitle = "Tiêu đề cũ nằm trong file bộ chữ của lần dựng trước đó";
    files.loadEpisode.mockResolvedValue({ key: "k", headings: ["Mở cửa"], marks, narration: "Cô An tỉnh lại.", cast, copy: { ...old, tieuDe: fileTitle } });
    generateJson.mockResolvedValueOnce(clean);

    await audit();

    const request = JSON.stringify(generateJson.mock.calls[0][0]);
    expect(request).toContain(title);
    expect(request).not.toContain(fileTitle);
  });

  it("AC-2 AC-5 [YC-1] đã thay bìa rồi thì soát bộ chữ trong dấu, và lượt hỏng không làm mất nó", async () => {
    const mark = { fingerprint: "cũ", outcome: CoverAuditOutcome.Replaced, attempts: 0, thumbnailId: 200, cover: fresh.bia };
    generateJson.mockResolvedValueOnce(offTopic).mockResolvedValueOnce(fresh).mockResolvedValueOnce(clean);
    files.drawCover.mockRejectedValue(new CoverRenderError());

    await expect(audit(mark, 200)).resolves.toBe(CoverAuditOutcome.Failed);

    const request = JSON.stringify(generateJson.mock.calls[0][0]);
    expect(request).toContain(fresh.bia.chu);
    expect(request).not.toContain(old.bia.chu);
    expect(savedMark().cover).toEqual(fresh.bia);
  });

  it("AC-2 [YC-1] ảnh trên hàng đã khác ảnh trong dấu thì bỏ bộ chữ trong dấu", async () => {
    const mark = { fingerprint: "cũ", outcome: CoverAuditOutcome.Replaced, attempts: 0, thumbnailId: 200, cover: fresh.bia };
    generateJson.mockResolvedValueOnce(clean);

    await expect(audit(mark)).resolves.toBe(CoverAuditOutcome.Passed);

    const request = JSON.stringify(generateJson.mock.calls[0][0]);
    expect(request).toContain(old.bia.chu);
    expect(request).not.toContain(fresh.bia.chu);
    expect(savedMark().cover).toBeUndefined();
  });

  it.each([
    ["tiêu đề bị chê", async () => ({ ...clean, tieuDe: offTopic.chuBia })],
    ["viết lại vẫn lệch", async ({ job }: { job: string }) => (job === "seo" ? fresh : offTopic)],
  ])("AC-4 [YC-1] %s nhưng hàng không còn chờ duyệt thì bỏ kết quả, không nhắn", async (_name, answer) => {
    generateJson.mockImplementation(answer);
    desk.saveAuditMark.mockResolvedValue(false);

    await expect(audit()).resolves.toBe(CoverAuditOutcome.Dropped);

    expect(announceOwner).not.toHaveBeenCalled();
  });
});
