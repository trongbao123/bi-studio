import { beforeEach, describe, expect, it, vi } from "vitest";
import { BOOKS } from "./book-shelf";
import { runWriter } from "./run";
import type { WriteRequest } from "./write-script";

const [book] = BOOKS;
const SECTION = { tieuDe: "MỞ ĐẦU", loi: "Một câu." };
const SECRET_REASON = "chữ kịch bản bí mật";

const mocks = vi.hoisted(() => ({
  gh: vi.fn(), generateJson: vi.fn(), isPaused: vi.fn(), isOn: vi.fn(), block: vi.fn(), stranded: vi.fn(), loadDrafts: vi.fn(),
  saveDraft: vi.fn(), store: vi.fn(), fetchSource: vi.fn(), writeEpisode: vi.fn(), absent: vi.fn(), notify: vi.fn(),
}));

vi.mock("node:child_process", () => ({
  execFile: (_file: string, args: string[], done: (error: Error | null, output: string) => void) => {
    const failure = mocks.gh(args) as Error | undefined;
    done(failure ?? null, "");
  },
}));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ name: "giả", generateJson: mocks.generateJson, generateText: vi.fn() }) }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.isPaused }));
vi.mock("@/lib/notify", () => ({ notify: mocks.notify }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/prompts/store", () => ({ loadPromptPack: vi.fn(), absentPromptKeys: mocks.absent, rejectedPromptKeys: () => [], promptText: (key: string) => key }));
vi.mock("./source-text", () => ({ fetchSource: mocks.fetchSource }));
vi.mock("./write-script", () => ({ writeEpisode: mocks.writeEpisode }));
vi.mock("./writer-desk", () => ({
  isChannelOn: mocks.isOn, writerBlock: mocks.block, strandedVideos: mocks.stranded, loadDrafts: mocks.loadDrafts, saveDraft: mocks.saveDraft, storeEpisode: mocks.store,
}));

const lastDraft = () => mocks.saveDraft.mock.lastCall?.[1];

describe("một lượt của lịch", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.isPaused.mockResolvedValue(false);
    mocks.isOn.mockResolvedValue(true);
    mocks.block.mockResolvedValue(null);
    mocks.stranded.mockResolvedValue([]);
    mocks.loadDrafts.mockResolvedValue({});
    mocks.absent.mockReturnValue([]);
    mocks.fetchSource.mockResolvedValue(["Paragraph"]);
    mocks.writeEpisode.mockResolvedValue({ title: "Tập", content: "# 1. MỞ ĐẦU\nMột câu." });
    mocks.store.mockResolvedValue(77);
  });

  it("AC-1: viết xong thì cất rồi gọi máy dựng đúng video", async () => {
    await runWriter();

    expect(mocks.store).toHaveBeenCalledWith(expect.objectContaining({ book, title: "Tập" }));
    expect(mocks.gh.mock.calls).toEqual([[expect.arrayContaining(["detective.yml", "video_id=77"])]]);
  });

  it.each(["isPaused", "isOn"] as const)("AC-2: %s báo nghỉ thì không gọi máy dựng, không viết, kể cả có video bị bỏ quên", async (name) => {
    mocks[name].mockResolvedValue(name === "isPaused");
    mocks.stranded.mockResolvedValue([5]);
    await runWriter();

    expect(mocks.gh).not.toHaveBeenCalled();
    expect(mocks.writeEpisode).not.toHaveBeenCalled();
  });

  it("AC-2, AC-5: kho đầy thì chỉ gọi lại video bị bỏ quên", async () => {
    mocks.stranded.mockResolvedValue([5]);
    mocks.block.mockResolvedValue("Đang có 2 tập chưa đăng.");
    await runWriter();

    expect(mocks.gh).toHaveBeenCalledTimes(1);
    expect(mocks.writeEpisode).not.toHaveBeenCalled();
  });

  it("AC-5: gọi lại một video hỏng thì video khác và khâu viết vẫn chạy", async () => {
    mocks.stranded.mockResolvedValue([5, 6]);
    mocks.gh.mockReturnValueOnce(new Error("gh 502"));
    await runWriter();

    expect(mocks.gh).toHaveBeenCalledTimes(3);
    expect(mocks.store).toHaveBeenCalledTimes(1);
  });

  it("chủ kênh tạm dừng lúc đang viết thì giữ bản viết, không dựng", async () => {
    mocks.block.mockResolvedValueOnce(null).mockResolvedValueOnce("Kênh đang tạm dừng.");
    await runWriter();

    expect(mocks.store).not.toHaveBeenCalled();
    expect(mocks.gh).not.toHaveBeenCalled();
  });

  it("thiếu lời nhắc trong kho thì dừng, không đổ lỗi cho sách", async () => {
    mocks.absent.mockReturnValue(["detective.plan"]);
    await expect(runWriter()).rejects.toThrow("detective.plan");

    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  it("AC-4: tải sách hỏng hoặc AI ngừng trả lời thì đếm là kẹt, không đếm là sách hỏng", async () => {
    mocks.fetchSource.mockRejectedValueOnce(new Error("404"));
    await expect(runWriter()).rejects.toThrow("404");
    expect(lastDraft()).toMatchObject({ failures: 0, stalls: 1, lastError: "404" });

    mocks.generateJson.mockRejectedValue(new Error("hết lượt"));
    mocks.writeEpisode.mockImplementationOnce(({ ai }: WriteRequest) => ai.generateJson({} as never));
    await expect(runWriter()).rejects.toThrow("hết lượt");
    expect(lastDraft()).toMatchObject({ failures: 0, stalls: 1 });
  });

  it("AC-4: AI có trả lời mà bản viết không đạt thì đếm là sách hỏng", async () => {
    mocks.loadDrafts.mockResolvedValue({ [book.key]: { failures: 1, stalls: 2, sections: [SECTION] } });
    mocks.writeEpisode.mockImplementationOnce(async ({ ai }: WriteRequest) => {
      await ai.generateJson({} as never);
      throw new Error("chưa đạt");
    });
    await expect(runWriter()).rejects.toThrow("chưa đạt");

    expect(lastDraft()).toMatchObject({ failures: 2, stalls: 2, sections: [SECTION] });
  });

  it.each([[6, 0], [7, 1]])("AC-4: đã kẹt %i lượt, kẹt thêm một lượt thì báo bỏ sách %i lần", async (stalls, notices) => {
    mocks.loadDrafts.mockResolvedValue({ [book.key]: { failures: 0, stalls } });
    mocks.fetchSource.mockRejectedValue(new Error("404"));
    await expect(runWriter()).rejects.toThrow("404");

    expect(mocks.notify).toHaveBeenCalledTimes(notices);
  });

  it("AC-4: lượt có viết thêm được thì xoá số lượt kẹt và giữ phần mới", async () => {
    mocks.loadDrafts.mockResolvedValue({ [book.key]: { failures: 1, stalls: 5, sections: [SECTION] } });
    mocks.writeEpisode.mockImplementationOnce(async ({ ai, save }: WriteRequest) => {
      await ai.generateJson({} as never);
      await save({ sections: [SECTION, SECTION] });
      throw new Error("hết lượt");
    });
    await expect(runWriter()).rejects.toThrow("hết lượt");

    expect(lastDraft()).toMatchObject({ failures: 1, stalls: 0, sections: [SECTION, SECTION] });
  });

  it("AC-6: log không chứa lý do chi tiết", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    mocks.writeEpisode.mockRejectedValue(new Error(SECRET_REASON));
    await expect(runWriter()).rejects.toThrow();

    expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET_REASON);
  });
});
