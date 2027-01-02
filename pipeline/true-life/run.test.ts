import { beforeEach, describe, expect, it, vi } from "vitest";
import { SourceShortageError } from "./article-fetch";
import { runWriter } from "./run";

const mocks = vi.hoisted(() => ({
  gh: vi.fn(), isPaused: vi.fn(), notify: vi.fn(), generateJson: vi.fn(), absent: vi.fn(),
  readSources: vi.fn(), writeEpisode: vi.fn(), switchedOn: vi.fn(), pick: vi.fn(),
  isOn: vi.fn(), block: vi.fn(), stranded: vi.fn(), loadDrafts: vi.fn(), saveDraft: vi.fn(), store: vi.fn(),
}));
vi.mock("node:child_process", () => ({
  execFile: (_file: string, args: string[], done: (failure: unknown, out: string) => void) => {
    const failure: unknown = mocks.gh(args);
    done(failure ?? null, "");
  },
}));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ name: "giả", generateJson: mocks.generateJson, generateText: vi.fn() }) }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.isPaused }));
vi.mock("@/lib/notify", () => ({ notify: mocks.notify }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/prompts/store", () => ({
  loadPromptPack: vi.fn(), absentPromptKeys: mocks.absent, rejectedPromptKeys: () => [], promptText: (key: string) => key,
}));
vi.mock("./article-fetch", async (load) => ({
  ...await load<typeof import("./article-fetch")>(), readSources: mocks.readSources,
}));
vi.mock("./write-script", () => ({ writeEpisode: mocks.writeEpisode }));
vi.mock("./switch", () => ({ isWriterSwitchedOn: mocks.switchedOn }));
vi.mock("./story-shelf", async (load) => ({
  ...await load<typeof import("./story-shelf")>(), pickStory: mocks.pick,
}));
vi.mock("./writer-desk", () => ({
  isChannelOn: mocks.isOn, writerBlock: mocks.block, strandedVideos: mocks.stranded,
  loadDrafts: mocks.loadDrafts, saveDraft: mocks.saveDraft, storeEpisode: mocks.store,
}));

const story = { key: "a", title: "Chuyện A", summary: "Tóm tắt", sources: ["https://a.vn/1"] };
const lastDraft = () => mocks.saveDraft.mock.lastCall?.[1];

describe("một lượt của lịch chuyện có thật", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.isPaused.mockResolvedValue(false);
    mocks.switchedOn.mockResolvedValue(true);
    mocks.isOn.mockResolvedValue(true);
    mocks.block.mockResolvedValue(null);
    mocks.stranded.mockResolvedValue([]);
    mocks.loadDrafts.mockResolvedValue({});
    mocks.absent.mockReturnValue([]);
    mocks.pick.mockReturnValue(story);
    mocks.readSources.mockResolvedValue({ source: ["Đoạn"], urls: ["https://a.vn/1"] });
    mocks.writeEpisode.mockResolvedValue({ title: "Tập", content: "Một câu." });
    mocks.store.mockResolvedValue(77);
  });

  it("AC-1: viết đúng một chuyện kế rồi gọi render.yml cho video vừa cất", async () => {
    await runWriter();

    expect(mocks.writeEpisode).toHaveBeenCalledTimes(1);
    expect(mocks.store).toHaveBeenCalledWith(expect.objectContaining({ story, title: "Tập" }));
    expect(mocks.gh.mock.calls).toEqual([[expect.arrayContaining(["render.yml", "video_id=77"])]]);
  });

  it("AC-1: đủ 2 tập chưa đăng thì nghỉ, không gọi AI", async () => {
    mocks.block.mockResolvedValue("Đang có 2 tập chưa đăng.");

    await runWriter();

    expect(mocks.writeEpisode).not.toHaveBeenCalled();
    expect(mocks.gh).not.toHaveBeenCalled();
  });

  it.each(["isPaused", "isOn"] as const)("AC-1: %s báo nghỉ thì không viết, không gọi máy dựng", async (name) => {
    mocks[name].mockResolvedValue(name === "isPaused");
    mocks.stranded.mockResolvedValue([5]);

    await runWriter();

    expect(mocks.writeEpisode).not.toHaveBeenCalled();
    expect(mocks.gh).not.toHaveBeenCalled();
  });

  it("AC-9: công tắc chưa bật thì lịch không làm gì", async () => {
    mocks.switchedOn.mockResolvedValue(false);
    mocks.stranded.mockResolvedValue([5]);

    await runWriter();

    expect(mocks.readSources).not.toHaveBeenCalled();
    expect(mocks.writeEpisode).not.toHaveBeenCalled();
    expect(mocks.gh).not.toHaveBeenCalled();
  });

  it("AC-2: thiếu bài đọc được thì không viết, báo lý do, không tính là hỏng nội dung", async () => {
    mocks.readSources.mockRejectedValue(new SourceShortageError("Chỉ đọc được 2 bài."));

    await runWriter();

    expect(mocks.writeEpisode).not.toHaveBeenCalled();
    expect(mocks.store).not.toHaveBeenCalled();
    expect(mocks.saveDraft).not.toHaveBeenCalled();
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });

  it("AC-7: viết hỏng nội dung thì đếm một lần và giữ phần đã lưu", async () => {
    mocks.loadDrafts.mockResolvedValue({ a: { sections: ["đoạn một"], failures: 1 } });
    mocks.writeEpisode.mockImplementation(async ({ ai }) => {
      await ai.generateJson("script-doctor", { prompt: "x" });
      throw new Error("Đoạn sai nguồn");
    });

    await expect(runWriter()).rejects.toThrow("Đoạn sai nguồn");

    expect(lastDraft()).toMatchObject({ sections: ["đoạn một"], failures: 2 });
  });

  it("AC-7: hỏng lần thứ ba thì bỏ qua chuyện và báo chủ kênh", async () => {
    mocks.loadDrafts.mockResolvedValue({ a: { sections: [], failures: 2 } });
    mocks.writeEpisode.mockImplementation(async ({ ai }) => {
      await ai.generateJson("script-doctor", { prompt: "x" });
      throw new Error("Đoạn sai nguồn");
    });

    await expect(runWriter()).rejects.toThrow();

    expect(lastDraft()).toMatchObject({ failures: 3 });
    expect(mocks.notify).toHaveBeenCalled();
  });

  it("AC-7: lỗi hạ tầng khi AI chưa trả lời thì không tính là hỏng nội dung", async () => {
    mocks.generateJson.mockRejectedValue(new Error("502"));
    mocks.writeEpisode.mockImplementation(async ({ ai }) => {
      await ai.generateJson("script-doctor", { prompt: "x" });
    });

    await expect(runWriter()).rejects.toThrow("502");

    expect(lastDraft()).toMatchObject({ stalls: 1 });
    expect(lastDraft()?.failures ?? 0).toBe(0);
  });

  it("AC-1: gọi lại một video bị bỏ quên hỏng thì video khác và khâu viết vẫn chạy", async () => {
    mocks.stranded.mockResolvedValue([5, 6]);
    mocks.gh.mockReturnValueOnce(new Error("gh 502"));

    await runWriter();

    expect(mocks.gh).toHaveBeenCalledTimes(3);
    expect(mocks.writeEpisode).toHaveBeenCalledTimes(1);
  });
});
