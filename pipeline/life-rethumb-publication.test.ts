import { PgDialect } from "drizzle-orm/pg-core";
import { fixturePlaybook } from "../tests/fixtures/life-meta-playbook";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { textProvider } from "@/lib/ai";
import { lifeThumbnails } from "./render";
import { uploadAsset } from "./release";
import { retitleLife } from "./seo-redo";
import { lifeRethumb } from "./life-rethumb";

const mocks = vi.hoisted(() => ({ selectRows: vi.fn(), updateSet: vi.fn(), generateJson: vi.fn() }));
vi.mock("node:fs/promises", () => ({ mkdir: vi.fn(), readdir: vi.fn(async () => []), rm: vi.fn(), copyFile: vi.fn() }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (work: (connection: unknown) => unknown) => work({ execute: async () => [] }) }));
vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: mocks.selectRows }) }), update: () => ({ set: mocks.updateSet }) }) }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(async () => []), withCrewLessons: ({ text }: { text: string }) => text }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/story/life-meta-playbook", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/story/life-meta-playbook")>();
  return { ...original, getLifeMetaPlaybook: vi.fn(async () => fixturePlaybook) };
});
vi.mock("@/lib/youtube", () => ({ loadLifeMetadataChannel: vi.fn(async () => ({ name: "Kênh thử" })), accessToken: vi.fn(), channelOfVideo: vi.fn(), getYoutubeAuth: vi.fn() }));
vi.mock("./render", () => ({ lifeThumbnails: vi.fn() }));
vi.mock("./release", () => ({ ensureRelease: vi.fn(async () => 1), uploadAsset: vi.fn() }));
vi.mock("./progress", () => ({ Tracker: class {} }));
vi.mock("./youtube", () => ({ chooseThumbnail: vi.fn(), setThumbnail: vi.fn() }));

const title = "10 năm sau, con trai đóng sầm cổng hỏi tôi: “Ông là ai?”";
const story = "10 năm sau tôi trở về làng. Con trai đóng sầm cổng hỏi tôi: Ông là ai? Vợ đứng bên nồi bún riêu.";
const captions = { thumbnailText: "Con trai đóng sầm cổng", thumbnailTextConfront: "Tôi trắng tay trở về", thumbnailTextReversal: "Vợ đứng bên nồi bún riêu" };
const generated = { ...captions, thumbnailCast: "cast", thumbnailPrompt: "B", thumbnailPromptConfront: "A", thumbnailPromptReversal: "C", characterLook: "look" };
const passed = { title: [], description: [], thumbnailText: [], thumbnailTextConfront: [], thumbnailTextReversal: [] };
const meta = { title, description: "Các cô bác ạ, người cha trở về làng sau 10 năm. Con trai đóng sầm cổng hỏi ông là ai.", tags: [], shortTitle: "", shortDescription: "" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.selectRows.mockReset().mockResolvedValueOnce([{ id: 1, chapterId: 2, meta }]).mockResolvedValueOnce([{ id: 2, seriesId: 3, number: 1, title: "Tiêu đề không phải bằng chứng", outline: "Mẹ bán đất", content: story }]).mockResolvedValueOnce([{ title: "Kênh", genre: "Chuyện đời", channel: "main" }]);
  mocks.updateSet.mockReturnValue({ where: vi.fn() });
  mocks.generateJson.mockReset().mockImplementation(async request => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP") ? passed : generated);
  vi.mocked(textProvider).mockReturnValue({ name: "fake", generateJson: mocks.generateJson } as never);
  vi.mocked(lifeThumbnails).mockResolvedValue([
    { id: "a", file: "a.jpg", caption: captions.thumbnailTextConfront }, { id: "b", file: "b.jpg", caption: captions.thumbnailText }, { id: "c", file: "c.jpg", caption: captions.thumbnailTextReversal },
  ]);
});

describe("LIFE-META-FROM-RIVALS AC5 rethumb publication gate", () => {
  it("audits all actual fields from content before drawing and persists the complete audited set", async () => {
    await lifeRethumb(1);
    const audit = mocks.generateJson.mock.calls[1][0];
    expect(audit.prompt).toContain(story);
    expect(audit.prompt).not.toContain(meta.description);
    expect(audit.prompt).not.toContain("Mẹ bán đất");
    expect(lifeThumbnails).toHaveBeenCalledWith(expect.objectContaining({ m: expect.objectContaining({ ...captions, lifePublicationAudit: { status: "passed", scope: "captions" } }), thumbnailRules: fixturePlaybook.thumbnailRules }));
    const patch = JSON.parse(new PgDialect().sqlToQuery(mocks.updateSet.mock.calls[0][0].meta).params[0] as string);
    expect(patch).toMatchObject({ ...captions, lifePublicationAudit: { status: "passed", scope: "captions" } });
    expect(patch).not.toHaveProperty("title");
  });

  it("regenerates elderly captions against the short format before drawing the replacement", async () => {
    const elderProfile = { age: 68, gender: "male", topicGroup: "inheritance_conflict" };
    const compact = { thumbnailText: "CON ĐÓNG CỔNG", thumbnailTextConfront: "ĐÓNG CỔNG", thumbnailTextReversal: "CHA TRỞ VỀ" };
    mocks.selectRows.mockReset().mockResolvedValueOnce([{ id: 4, chapterId: 2, meta }])
      .mockResolvedValueOnce([{ id: 2, seriesId: 3, number: 1, title, content: story, elderProfile }])
      .mockResolvedValueOnce([{ title: "Kênh", genre: "Chuyện đời", channel: "main" }]);
    mocks.generateJson.mockResolvedValueOnce(generated).mockResolvedValueOnce(passed)
      .mockResolvedValueOnce({ ...generated, ...compact }).mockResolvedValueOnce(passed);
    await lifeRethumb(4);
    const request = mocks.generateJson.mock.calls[0][0];
    expect(request.system).toContain("[life.thumb_text_rule]");
    expect(request.schema.shape.thumbnailText.description).toContain("[life.thumb_text_rule]");
    expect(mocks.generateJson).toHaveBeenCalledTimes(4);
    expect(lifeThumbnails).toHaveBeenCalledWith(expect.objectContaining({ m: expect.objectContaining(compact) }));
  });

  it("blocks unresolved errors after two rewrites before any image draw or upload", async () => {
    mocks.generateJson.mockImplementation(async request => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP") ? { ...passed, thumbnailText: ["Sai người đóng cổng"] } : generated);
    await expect(lifeRethumb(1)).rejects.toThrow("Sai người đóng cổng");
    expect(mocks.generateJson).toHaveBeenCalledTimes(6);
    expect(lifeThumbnails).not.toHaveBeenCalled();
    expect(uploadAsset).not.toHaveBeenCalled();
    expect(mocks.updateSet).not.toHaveBeenCalled();
  });

  it("N18 rethumb does not audit locked legacy title or description and leaves them unchanged", async () => {
    const historical = { ...meta, title: "Tiêu đề cũ " + "dài ".repeat(30), description: "Mô tả cũ chưa có giọng radio." };
    mocks.selectRows.mockReset().mockResolvedValueOnce([{ id: 1, chapterId: 2, meta: historical }]).mockResolvedValueOnce([{ id: 2, seriesId: 3, number: 1, title: "Mẹ bán đất", outline: "Mẹ bán đất", content: story }]).mockResolvedValueOnce([{ title: "Kênh", genre: "Chuyện đời", channel: "main" }]);
    await lifeRethumb(1);
    const audit = JSON.parse(mocks.generateJson.mock.calls[1][0].prompt);
    expect(audit.finalPublication).not.toHaveProperty("title");
    expect(audit.finalPublication).not.toHaveProperty("description");
    const patch = JSON.parse(new PgDialect().sqlToQuery(mocks.updateSet.mock.calls[0][0].meta).params[0] as string);
    expect(patch).toMatchObject({ lifePublicationAudit: { status: "passed", scope: "captions" } });
    expect(patch).not.toHaveProperty("title");
    expect(patch).not.toHaveProperty("description");
    expect(mocks.generateJson.mock.calls[0][0].prompt).not.toContain("Mẹ bán đất");
    expect(mocks.generateJson.mock.calls[0][0].prompt).toContain(story);
  });

  it("N18 retitle supports known selected caption without claiming unknown variants passed", async () => {
    const legacy = { ...meta, title: "10 năm sau tôi trở về", thumbnailText: captions.thumbnailText };
    mocks.selectRows.mockReset().mockResolvedValueOnce([{ id: 1, chapterId: 2, meta: legacy }]).mockResolvedValueOnce([{ id: 2, seriesId: 3, number: 1, title, content: story }]).mockResolvedValueOnce([{ title: "Kênh", genre: "Chuyện đời", channel: "main" }]);
    await retitleLife(1);
    const auditedCopy = JSON.parse(mocks.generateJson.mock.calls[0][0].prompt).finalPublication;
    expect(auditedCopy).not.toHaveProperty("description");
    expect(auditedCopy).not.toHaveProperty("thumbnailTextConfront");
    expect(auditedCopy).not.toHaveProperty("thumbnailTextReversal");
    const persisted = mocks.updateSet.mock.calls[0][0].meta;
    expect(persisted.lifePublicationAudit).toBeUndefined();
    expect(persisted.title).toBe(title);
  });

  it("retitle audits the title and all known captions without certifying the untouched description", async () => {
    const legacy = { ...meta, ...captions, title: "10 năm sau tôi trở về" };
    mocks.selectRows.mockReset().mockResolvedValueOnce([{ id: 1, chapterId: 2, meta: legacy }]).mockResolvedValueOnce([{ id: 2, seriesId: 3, number: 1, title, content: story }]).mockResolvedValueOnce([{ title: "Kênh", genre: "Chuyện đời", channel: "main" }]);
    await retitleLife(1);
    expect(JSON.parse(mocks.generateJson.mock.calls[0][0].prompt).finalPublication).toEqual({ title, ...captions });
    expect(mocks.updateSet.mock.calls[0][0].meta).toMatchObject({ title, description: legacy.description, lifePublicationAudit: { status: "passed", scope: "captions" } });
  });

  it("replaces the composed title header while keeping narration, timestamps and credits intact", async () => {
    const oldTitle = "10 năm sau tôi trở về";
    const body = [meta.description, "00:00 Mở đầu", "Nhạc nền: Long Note Four"].join("\n\n");
    const legacy = { ...meta, ...captions, title: oldTitle, description: [oldTitle, body].join("\n\n") };
    mocks.selectRows.mockReset().mockResolvedValueOnce([{ id: 1, chapterId: 2, meta: legacy }]).mockResolvedValueOnce([{ id: 2, seriesId: 3, number: 1, title, content: story }]).mockResolvedValueOnce([{ title: "Kênh", genre: "Chuyện đời", channel: "main" }]);
    await retitleLife(1);
    expect(mocks.updateSet.mock.calls[0][0].meta.description).toBe([title, body].join("\n\n"));
  });

  it("blocks partial image render before upload or metadata update", async () => {
    vi.mocked(lifeThumbnails).mockResolvedValue([{ id: "a", file: "a.jpg", caption: captions.thumbnailTextConfront }]);
    await expect(lifeRethumb(1)).rejects.toThrow("Chưa vẽ đủ ba");
    expect(uploadAsset).not.toHaveBeenCalled();
    expect(mocks.updateSet).not.toHaveBeenCalled();
  });
});
