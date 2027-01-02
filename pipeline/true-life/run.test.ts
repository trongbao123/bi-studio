import { beforeEach, describe, expect, it, vi } from "vitest";
import { SourceShortageError } from "./article-fetch";
import { BLOCK_NOTICE_KEY, SHELF_NOTICE_KEY } from "./constants/true-life.constant";
import { runWriter } from "./run";

const mocks = vi.hoisted(() => ({
  gh: vi.fn(), isPaused: vi.fn(), notify: vi.fn(), generateJson: vi.fn(), absent: vi.fn(),
  readSources: vi.fn(), writeEpisode: vi.fn(), switchedOn: vi.fn(), pick: vi.fn(),
  isOn: vi.fn(), block: vi.fn(), stranded: vi.fn(), loadDrafts: vi.fn(), saveDraft: vi.fn(), store: vi.fn(),
  stuck: vi.fn(), loadNotice: vi.fn(), saveNotice: vi.fn(), dropNotice: vi.fn(), exit: vi.fn(),
}));
vi.mock("@/lib/ai/job-usage", async (load) => ({
  ...await load<typeof import("@/lib/ai/job-usage")>(), exitWhenUsageSettled: mocks.exit,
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
  stuckEpisodes: mocks.stuck, loadNotice: mocks.loadNotice,
  saveNotice: mocks.saveNotice, dropNotice: mocks.dropNotice,
}));
const { pickStory: realPick, TRUE_STORIES } = await vi.importActual<typeof import("./story-shelf")>("./story-shelf");
const [firstStory, secondStory] = TRUE_STORIES;
const updatedAt = new Date("2027-01-01T00:00:00.000Z");
const reading = { source: ["Đoạn"], urls: ["https://a.vn/1"] };
const plan = { tieuDe: "Tập" };
const savedDrafts = () => mocks.saveDraft.mock.calls.map(([, draft]) => draft);
const shortage = () => new SourceShortageError("Chỉ đọc được 2 bài.");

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
    mocks.stuck.mockResolvedValue([]);
    mocks.loadNotice.mockResolvedValue(null);
    mocks.notify.mockResolvedValue(undefined);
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

  it("AC-2: không chuyện nào đọc được thì thử hết kệ, không đếm, nhắn đúng một lần", async () => {
    mocks.pick.mockImplementation(realPick);
    mocks.readSources.mockRejectedValue(shortage());

    await runWriter();

    const tried = mocks.readSources.mock.calls.map(([request]) => request.urls);
    expect(tried).toEqual(TRUE_STORIES.map(({ sources }) => sources));
    expect(mocks.writeEpisode).not.toHaveBeenCalled();
    expect(mocks.saveDraft).not.toHaveBeenCalled();
    expect(mocks.notify).toHaveBeenCalledTimes(1);

    mocks.loadNotice.mockResolvedValue(mocks.saveNotice.mock.lastCall?.[1]);
    await runWriter();

    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });

  it("AC-2: mọi chuyện đứng trước chuyện đọc được đều bị tính thiếu bài, kể cả quá ba chuyện", async () => {
    mocks.pick.mockImplementation(realPick);
    for (let index = 0; index < 4; index += 1) {
      mocks.readSources.mockRejectedValueOnce(shortage());
    }

    await runWriter();

    expect(mocks.writeEpisode).toHaveBeenCalledWith(expect.objectContaining({ story: TRUE_STORIES[4] }));
    for (const { key } of TRUE_STORIES.slice(0, 4)) {
      expect(mocks.saveDraft).toHaveBeenCalledWith(key, expect.objectContaining({ stalls: 1 }));
    }
    expect(mocks.dropNotice).toHaveBeenCalledWith(SHELF_NOTICE_KEY);
  });

  it("AC-2: kệ hết chuyện chỉ nhắn một lần", async () => {
    mocks.pick.mockReturnValue(null);

    await runWriter();
    mocks.loadNotice.mockResolvedValue(mocks.saveNotice.mock.lastCall?.[1]);
    await runWriter();

    expect(mocks.notify).toHaveBeenCalledTimes(1);
    expect(mocks.notify.mock.calls[0][0]).toContain("hết chuyện");
    expect(mocks.saveNotice).toHaveBeenCalledWith(SHELF_NOTICE_KEY, expect.any(String));
  });

  it("AC-2: nháp chỉ có nguồn nạp sẵn thì dùng đúng nguồn đó, không tải báo", async () => {
    const preloaded = { source: ["Đã lọc"], urls: ["https://a.vn/9"] };
    mocks.loadDrafts.mockResolvedValue({ a: { reading: preloaded } });

    await runWriter();

    expect(mocks.readSources).not.toHaveBeenCalled();
    expect(mocks.writeEpisode).toHaveBeenCalledWith(expect.objectContaining({ source: ["Đã lọc"] }));
    expect(mocks.store).toHaveBeenCalledWith(expect.objectContaining({ story: { ...story, sources: preloaded.urls } }));
  });

  it("AC-7: bài nguồn trên kệ đổi thì bỏ nguồn cũ trong nháp và đếm lại từ đầu", async () => {
    mocks.loadDrafts.mockResolvedValue({ a: { sections: ["cũ"], plan, reading, stalls: 99, shelfSources: ["https://a.vn/0"] } });

    await runWriter();

    expect(mocks.readSources).toHaveBeenCalledTimes(1);
    const fresh = { failures: 0, stalls: 0, sections: [], shelfSources: story.sources };
    const readAgain = { source: ["Đoạn"], urls: ["https://a.vn/1"] };
    expect(mocks.saveDraft).toHaveBeenNthCalledWith(1, "a", { ...fresh, reading: readAgain });
  });

  it("AC-7: lời nhắc thiếu thì nhật ký nêu đúng bước và tên khoá, không đếm cho chuyện", async () => {
    mocks.absent.mockReturnValue(["trueLife.plan"]);
    const printed = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(runWriter()).rejects.toThrow("trueLife.plan");

    const log = printed.mock.calls.flat().join("\n");
    printed.mockRestore();
    expect(log).toContain("trueLife.plan");
    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  it("AC-2: chuyện thiếu bài bị đếm một lần và máy viết ngay chuyện kế", async () => {
    mocks.pick.mockImplementation(realPick);
    mocks.readSources.mockRejectedValueOnce(shortage());

    await runWriter();

    expect(mocks.writeEpisode).toHaveBeenCalledWith(expect.objectContaining({ story: secondStory }));
    expect(mocks.saveDraft).toHaveBeenCalledWith(firstStory.key, expect.objectContaining({ stalls: 1 }));
    expect(mocks.store).toHaveBeenCalledTimes(1);
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("AC-2: thiếu bài đủ số lượt thì bỏ chuyện và báo đúng một lần", async () => {
    mocks.pick.mockImplementation(realPick);
    mocks.loadDrafts.mockResolvedValue({ [firstStory.key]: { sections: [], stalls: 7 } });
    mocks.readSources.mockRejectedValueOnce(shortage());

    await runWriter();

    expect(mocks.saveDraft).toHaveBeenCalledWith(firstStory.key, expect.objectContaining({ stalls: 8 }));
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });

  it("AC-2: cất nguồn ngay sau lượt đọc và mọi lần cất đều mang theo", async () => {
    mocks.writeEpisode.mockImplementation(async ({ save }) => {
      await save({ plan, sections: ["một"] });
      await save({ plan, sections: ["một"], isPolished: true });

      return { title: "Tập", content: "Một câu." };
    });

    await runWriter();

    expect(savedDrafts().length).toBeGreaterThanOrEqual(3);
    for (const draft of savedDrafts()) {
      expect(draft).toMatchObject({ reading });
    }
  });

  it("AC-2: lượt sau khi đã cất mẻ dùng lại nguồn cũ, chỉ ghi địa chỉ đã đọc thật", async () => {
    mocks.writeEpisode.mockImplementationOnce(async ({ save }) => {
      await save({ plan, sections: ["một"] });
      throw new Error("đứt giữa chừng");
    });
    await expect(runWriter()).rejects.toThrow();
    mocks.loadDrafts.mockResolvedValue({ a: lastDraft() });
    mocks.readSources.mockClear();

    await runWriter();

    expect(mocks.readSources).not.toHaveBeenCalled();
    expect(mocks.writeEpisode).toHaveBeenLastCalledWith(expect.objectContaining({ source: ["Đoạn"] }));
    expect(mocks.store).toHaveBeenCalledWith(
      expect.objectContaining({ story: { ...story, sources: reading.urls } }),
    );
  });

  it("AC-2: nháp có dàn ý mà thiếu nguồn đã đọc thì bỏ dàn ý và các phần, làm lại", async () => {
    mocks.loadDrafts.mockResolvedValue({ a: { plan, sections: ["cũ"], isPolished: true } });

    await runWriter();

    const [{ draft }] = mocks.writeEpisode.mock.lastCall!;
    expect(draft.plan).toBeUndefined();
    expect(draft.sections).toEqual([]);
    expect(draft.isPolished).toBeFalsy();
  });

  it("AC-7: viết thêm được thì cả hai bộ đếm về 0", async () => {
    mocks.loadDrafts.mockResolvedValue({ a: { sections: [], failures: 2, stalls: 3 } });
    mocks.writeEpisode.mockImplementation(async ({ ai, save }) => {
      await ai.generateJson("script-doctor", { prompt: "x" });
      await save({ plan, sections: ["một"] });
      expect(lastDraft()).toMatchObject({ failures: 0, stalls: 0 });
      throw new Error("Đoạn sai nguồn");
    });

    await expect(runWriter()).rejects.toThrow("Đoạn sai nguồn");

    expect(lastDraft()).toMatchObject({ failures: 0, stalls: 0 });
  });

  it("AC-1: nghỉ vì đủ tập mà có tập hỏng hoặc bị giữ thì nhắn mã video, trạng thái và cách gỡ", async () => {
    mocks.block.mockResolvedValue("Đang có 2 tập chưa đăng.");
    mocks.stuck.mockResolvedValue([{ id: 5, status: "failed", updatedAt }, { id: 6, status: "held", updatedAt }]);

    await runWriter();

    expect(mocks.notify).toHaveBeenCalledTimes(1);
    expect(mocks.notify.mock.calls[0][0]).toContain("5 (failed), 6 (held)");
    expect(mocks.notify.mock.calls[0][0]).toMatch(/duyệt.*dựng lại/);
    expect(mocks.saveNotice).toHaveBeenCalledWith(BLOCK_NOTICE_KEY, "5:failed:2027-01-01T00:00:00.000Z, 6:held:2027-01-01T00:00:00.000Z");
  });

  it("AC-1: danh sách tập kẹt không đổi thì không nhắn lại", async () => {
    mocks.block.mockResolvedValue("Đang có 2 tập chưa đăng.");
    mocks.stuck.mockResolvedValue([{ id: 5, status: "failed", updatedAt }]);
    mocks.loadNotice.mockResolvedValue("5:failed:2027-01-01T00:00:00.000Z");

    await runWriter();

    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it.each([null, "Đang có 2 tập chưa đăng."])("AC-1: hết chặn hoặc hết tập kẹt (%s) thì xoá dấu đã nhắn", async (block) => {
    mocks.block.mockResolvedValue(block);
    mocks.stuck.mockResolvedValue(block ? [] : [{ id: 5, status: "failed", updatedAt }]);

    await runWriter();

    expect(mocks.dropNotice).toHaveBeenCalledWith(BLOCK_NOTICE_KEY);
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("AC-1: tập dựng lại rồi hỏng tiếp thì nhắn lại", async () => {
    mocks.block.mockResolvedValue("Đang có 2 tập chưa đăng.");
    mocks.stuck.mockResolvedValue([{ id: 5, status: "failed", updatedAt: new Date("2027-01-02T00:00:00.000Z") }]);
    mocks.loadNotice.mockResolvedValue("5:failed:2027-01-01T00:00:00.000Z");

    await runWriter();

    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });

  it("AC-7: nhật ký lượt hỏng nêu lớp lỗi và bước, không in nội dung lỗi", async () => {
    const argv = process.argv;
    process.argv = ["node", "x/pipeline/true-life/run.ts"];
    vi.resetModules();
    mocks.loadDrafts.mockRejectedValue(new TypeError("nội dung bài viết"));
    const printed = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await import("./run");
    await vi.waitFor(() => expect(mocks.exit).toHaveBeenCalledWith(1));
    process.argv = argv;

    const log = printed.mock.calls.flat().join("\n");
    printed.mockRestore();
    expect(log).toContain("TypeError");
    expect(log).toContain("chọn chuyện");
    expect(log).not.toContain("nội dung bài viết");
  });

  it("AC-7: viết hỏng nội dung thì đếm một lần và giữ phần đã lưu", async () => {
    mocks.loadDrafts.mockResolvedValue({ a: { sections: ["đoạn một"], failures: 1, reading } });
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
