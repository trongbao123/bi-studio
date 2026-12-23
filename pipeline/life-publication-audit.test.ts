import { fixturePlaybook } from "../tests/fixtures/life-meta-playbook";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { QuotaExhaustedError, textProvider } from "@/lib/ai";
import { videoMeta, refreshLifeMetadata } from "./prompts";

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: async () => [{ key: "life_meta_playbook_default_v1", value: fixturePlaybook }] }) }) }) }));
vi.mock("@/lib/ai", async (original) => ({ ...await original<typeof import("@/lib/ai")>(), textProvider: vi.fn() }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(async () => []), withCrewLessons: ({ text }: { text: string }) => text }));
vi.mock("@/lib/youtube", () => ({ loadLifeMetadataChannel: vi.fn(async () => ({ name: "Kênh", url: "https://youtube.com/@kenh" })) }));

const story = "10 năm sau Quang trở về làng. Con trai đóng sầm cổng, hỏi: Ông là ai? Liên đứng bên nồi bún riêu. Quang là người chồng bỏ vợ nghèo, nay trắng tay trở về.";
const series = { title: "Kênh", genre: "Chuyện đời", channel: "main" } as Series;
const chapter = { title: "Mẹ ép con bán nhà lấy 20 tỷ", outline: "Mẹ chết vì con giấu sổ đỏ", summary: "Con bán quán", content: story } as Chapter;
const title = "10 năm sau, con trai đóng sầm cổng hỏi tôi: “Ông là ai?”";
const draft = {
  title, description: "Các cô bác ạ, Quang trắng tay trở về làng sau 10 năm. Vừa đến cổng, anh đã bị con trai hỏi một câu khiến mình khựng lại. Liệu Liên có chịu nhìn anh?",
  tags: ["vợ nghèo", "chồng bỏ vợ", "người chồng bội bạc"], titleAlternatives: [], shortTitle: "short", shortDescription: "short", shortScript: "script",
  thumbnailText: "Con trai đóng sầm cổng", thumbnailTextConfront: "Tôi trắng tay trở về", thumbnailTextReversal: "Vợ đứng bên nồi bún riêu",
  thumbnailPrompt: "p", thumbnailPromptConfront: "p", thumbnailPromptReversal: "p", thumbnailCast: "cast", characterLook: "look",
};
const passed = { title: [], description: [], thumbnailText: [], thumbnailTextConfront: [], thumbnailTextReversal: [] };
const publication = { playbook: fixturePlaybook, channel: { name: "Kênh", url: "https://youtube.com/@kenh" } };
const generateJson = vi.fn();

beforeEach(() => {
  generateJson.mockReset();
  vi.mocked(textProvider).mockReturnValue({ name: "fake", generateJson } as never);
});

describe("LIFE-META-FROM-RIVALS AC5 independent final copy audit", () => {
  it("audits and renders the reviewer's exact public copy when SEO proposes different fields", async () => {
    const reviewedCopy = { title, description: draft.description, thumbnailText: "CON ĐÓNG CỔNG", thumbnailTextConfront: "CHA TRỞ VỀ", thumbnailTextReversal: "TÔI TRẮNG TAY" };
    generateJson.mockResolvedValueOnce({ ...draft, title: "Một tiêu đề khác", description: "Một mô tả khác" }).mockResolvedValueOnce(passed);
    const result = await videoMeta({ series, chapter, publication: { ...publication, reviewedCopy } });
    expect(JSON.parse(generateJson.mock.calls[1][0].prompt).finalPublication).toEqual(reviewedCopy);
    expect(result.title).toBe(title);
    expect(result.description).toContain(reviewedCopy.description);
    expect(result.thumbnailText).toBe(reviewedCopy.thumbnailText);
  });

  it("audits the actual final five fields against chapter.content alone", async () => {
    generateJson.mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    const result = await videoMeta({ series, chapter, publication });
    expect(generateJson).toHaveBeenCalledTimes(2);
    const audit = generateJson.mock.calls[1][0];
    expect(Object.keys(JSON.parse(audit.prompt).finalPublication)).toHaveLength(5);
    expect(audit.job).toBe("fact-check");
    expect(audit.prompt).toContain(story);
    expect(audit.prompt).toContain(draft.description);
    for (const caption of [draft.thumbnailText, draft.thumbnailTextConfront, draft.thumbnailTextReversal]) expect(audit.prompt).toContain(caption);
    expect(audit.prompt).not.toContain(chapter.outline);
    expect(audit.prompt).not.toContain(chapter.title);
    expect(audit.prompt).not.toContain(chapter.summary);
    expect(result).toMatchObject({ lifePublicationAudit: { status: "passed" } });
  });

  it("rewrites unsupported causal claims even when all names and numbers appear in source", async () => {
    const unsupported = { ...draft, description: "Liên bán quán vì Quang trở về." };
    generateJson.mockResolvedValueOnce(unsupported).mockResolvedValueOnce({ ...passed, description: ["Không có việc Liên bán quán hay nguyên nhân này."] }).mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    const result = await videoMeta({ series, chapter, publication });
    expect(result.description).toContain(draft.description);
    expect(generateJson.mock.calls[2][0].prompt).toContain("Không có việc Liên bán quán");
  });

  it("SEO-RIVAL AC-1 viết lại khi lời dẫn không kết bằng câu hỏi bỏ lửng", async () => {
    const flat = { ...draft, description: draft.description.replace("Liệu Liên có chịu nhìn anh?", "Liên không nhìn anh.") };
    generateJson.mockResolvedValueOnce(flat).mockResolvedValueOnce(passed).mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    const result = await videoMeta({ series, chapter, publication });
    expect(generateJson.mock.calls[2][0].prompt).toContain("câu hỏi bỏ lửng");
    expect(result.description).toContain(draft.description);
  });

  it("SEO-RIVAL AC-1 giữ nguyên bản chủ kênh đã duyệt dù lời dẫn không kết bằng câu hỏi", async () => {
    const reviewedCopy = { title, description: "Liên không nhìn anh.", thumbnailText: "CON ĐÓNG CỔNG", thumbnailTextConfront: "CHA TRỞ VỀ", thumbnailTextReversal: "TÔI TRẮNG TAY" };
    generateJson.mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    const result = await videoMeta({ series, chapter, publication: { ...publication, reviewedCopy } });
    expect(result.description).toContain(reviewedCopy.description);
  });

  it.each([
    ["hashtag tự viết", "Liên không nhìn anh. #chuyengiadinh", /hashtag/u],
    ["vượt trần byte", "Liên không nhìn anh. ".repeat(400), /5000 byte/u],
  ])("SEO-RIVAL báo ngay bản chủ kênh đã duyệt %s, không chạy vòng sửa AI", async (_name, description, message) => {
    const reviewedCopy = { title, description, thumbnailText: "CON ĐÓNG CỔNG", thumbnailTextConfront: "CHA TRỞ VỀ", thumbnailTextReversal: "TÔI TRẮNG TAY" };
    generateJson.mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    await expect(videoMeta({ series, chapter, publication: { ...publication, reviewedCopy } })).rejects.toThrow(message);
    expect(generateJson).toHaveBeenCalledTimes(1);
  });

  it.each(["10 NĂM CỔNG SẮT QUÁN VỢ ĐÓNG SẦM", "MẸ CHỒNG SỔ ĐỎ CĂN NHÀ", "CHỒNG TIN NHẮN ĐIỆN THOẠI"])("rewrites a noun stack rejected by the independent editor: %s", async caption => {
    const finding = "Các cụm danh từ đứng cạnh nhau chưa thành câu.";
    generateJson.mockResolvedValueOnce({ ...draft, thumbnailText: caption }).mockResolvedValueOnce({ ...passed, thumbnailText: [finding] }).mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    const result = await videoMeta({ series, chapter, publication });
    expect(JSON.parse(generateJson.mock.calls[1][0].prompt).finalPublication.thumbnailText).toBe(caption);
    expect(generateJson.mock.calls[2][0].prompt).toContain(finding);
    expect(result.thumbnailText).toBe(draft.thumbnailText);
  });

  it("META-GATE-HOLD AC-1 keeps best copy with issues after exactly two rewrites instead of throwing", async () => {
    generateJson.mockImplementation(async (request: { system: string }) => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP") ? { ...passed, thumbnailTextReversal: ["Sai người hành động"] } : draft);
    const result = await videoMeta({ series, chapter, publication });
    expect(generateJson).toHaveBeenCalledTimes(6);
    expect(result.metadataIssues?.join(" ")).toContain("Sai người hành động");
    expect(result.title).toBe(draft.title);
    expect(result.lifePublicationAudit).toBeUndefined();
  });

  it("META-GATE-HOLD AC-1 falls back to the approved chapter title when the AI title fails audit", async () => {
    generateJson.mockImplementation(async (request: { system: string }) => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP") ? { ...passed, title: ["Tiêu đề sai chi tiết"] } : draft);
    const result = await videoMeta({ series, chapter, publication });
    expect(result.title).toBe(chapter.title);
    expect(result.metadataIssues?.join(" ")).toContain("Tiêu đề AI không đạt");
  });

  it("META-GATE-HOLD AC-3 passing metadata carries no issues", async () => {
    generateJson.mockImplementation(async (request: { system: string }) => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP") ? passed : draft);
    const result = await videoMeta({ series, chapter, publication });
    expect(result.metadataIssues).toBeUndefined();
    expect(result.lifePublicationAudit).toBeDefined();
  });

  it("fails closed if the audit omits a field", async () => {
    generateJson.mockResolvedValueOnce(draft).mockResolvedValueOnce({ title: [], description: [] });
    await expect(videoMeta({ series, chapter, publication })).rejects.toThrow();
  });

  it("refresh audits the retained captions and retained title, rather than replacements it discards", async () => {
    const existing = { ...draft, thumbnailText: "Con trai hỏi ông là ai", thumbnailTextConfront: "Tôi trở về làng", thumbnailTextReversal: "Vợ vẫn đứng bên nồi bún" };
    generateJson.mockResolvedValueOnce(passed).mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    await refreshLifeMetadata({ series, chapter, existing });
    const audit = generateJson.mock.calls[2][0];
    expect(audit.prompt).toContain(existing.thumbnailText);
    expect(audit.prompt).toContain(existing.thumbnailTextConfront);
    expect(audit.prompt).toContain(existing.thumbnailTextReversal);
    expect(audit.prompt).not.toContain(draft.thumbnailTextReversal);
  });

  it("AC5 audits stored scene labels and neutralizes unsupported labels while preserving measured times", async () => {
    const existing = { ...draft, description: draft.description + "\n\n00:00 Người cha đạp xe về làng\n02:58 Đứa con đóng cổng" };
    generateJson.mockResolvedValueOnce(passed).mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...passed, timestampLabels: ["Nhãn Người cha đạp xe về làng sai phương tiện và ngày diễn ra."] }).mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...passed, timestampLabels: [] });
    const result = await refreshLifeMetadata({ series, chapter, existing });
    expect(generateJson.mock.calls[2][0].prompt).toContain("Người cha đạp xe về làng");
    const finalAudit = JSON.parse(generateJson.mock.calls[4][0].prompt);
    expect(finalAudit.finalPublication.timestampLabels).toContain("0:00 Phần 1");
    expect(result.description).not.toMatch(/Phần \d/);
    expect(result.description).not.toMatch(/\d:\d\d/);
    expect(result.description).not.toContain("Người cha đạp xe về làng");
  });

  it("N22 prose-only corrections retain valid scene labels and exclude machine timestamps from rewrite copy", async () => {
    const existing = { ...draft, description: draft.description + "\n\n00:00 Người cha trở về làng\n02:58 Đứa con đóng cổng\n05:10 Người vợ cũ nhìn theo" };
    generateJson.mockResolvedValueOnce(passed).mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...passed, timestampLabels: [], description: ["Câu giới thiệu cần ngắn hơn"] }).mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...passed, timestampLabels: [] });
    const result = await refreshLifeMetadata({ series, chapter, existing });
    expect(result.description).toContain("02:58 Đứa con đóng cổng");
    const correction = generateJson.mock.calls[3][0].prompt;
    const feedback = JSON.parse(correction.split("Viết lại bản công khai trước theo lỗi kiểm định:\n")[1]);
    expect(feedback.previousFinalCopy.description).not.toContain("02:58");
  });

  it("N18 legacy selected caption remains editable without inventing or certifying missing variants", async () => {
    const { thumbnailTextConfront, thumbnailTextReversal, ...existing } = draft;
    void thumbnailTextConfront; void thumbnailTextReversal;
    generateJson.mockImplementation(async request => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP") ? passed : draft);
    const result = await refreshLifeMetadata({ series, chapter, existing });
    expect(result.description).toContain(draft.description);
    expect(result.thumbnailTextConfront).toBeUndefined();
    expect(result.thumbnailTextReversal).toBeUndefined();
    expect(result.lifePublicationAudit).toBeUndefined();
    const audits = generateJson.mock.calls.filter(([request]) => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP"));
    for (const [audit] of audits) {
      expect(JSON.parse(audit.prompt).finalPublication).not.toHaveProperty("thumbnailTextConfront");
      expect(JSON.parse(audit.prompt).finalPublication).not.toHaveProperty("thumbnailTextReversal");
    }
  });

  it("N18 long historical title is regenerated coherently with known actual caption", async () => {
    const { thumbnailTextConfront, thumbnailTextReversal, ...legacy } = draft;
    void thumbnailTextConfront; void thumbnailTextReversal;
    const existing = { ...legacy, title: (title + " Những tháng ngày cũ không bao giờ trở lại trong ngôi nhà xưa").slice(0, 98) };
    generateJson.mockImplementation(async request => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP") ? passed : draft);
    const result = await refreshLifeMetadata({ series, chapter, existing });
    expect(result.title).toBe(title);
    expect(result.thumbnailText).toBe(existing.thumbnailText);
    expect(result.lifePublicationAudit).toBeUndefined();
  });

  it("N19 unsupported immutable caption blocks before any metadata writing attempt", async () => {
    generateJson.mockResolvedValue({ ...passed, thumbnailText: ["Con trai không bán quán"] });
    await expect(refreshLifeMetadata({ series, chapter, existing: draft })).rejects.toThrow(/lifethumbs/u);
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(generateJson.mock.calls[0][0].system).toContain("KIỂM ĐỊNH ĐỘC LẬP");
  });

  it("N19 malformed retained caption stops before either writer or auditor", async () => {
    await expect(refreshLifeMetadata({ series, chapter, existing: { ...draft, thumbnailText: "Mẹ / bán / quán" } })).rejects.toThrow(/lifethumbs/u);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("N18 semantically false pinned title unlocks on the first audit rejection", async () => {
    const existing = { ...draft, title: "10 năm sau, tôi bán quán cho con trai" };
    generateJson.mockResolvedValueOnce(passed).mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...passed, title: ["Người cha không bán quán"] }).mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    const result = await refreshLifeMetadata({ series, chapter, existing });
    expect(result.title).toBe(title);
    expect(generateJson).toHaveBeenCalledTimes(5);
  });

  it("N20 runtime life request excludes contrary private instructions and outline facts", async () => {
    const { metaRequest, lifeMetaSchema } = await import("./prompts");
    const request = metaRequest({ series, chapter, publication });
    expect(request.prompt).toContain(story);
    expect(request.prompt).not.toContain(chapter.outline);
    expect(request.prompt).not.toContain(chapter.title);
    expect(request.prompt).not.toContain(chapter.summary);
    expect(request.system).not.toContain("[life.meta_system]");
    expect(lifeMetaSchema(fixturePlaybook).shape.titleAlternatives.description).not.toContain("[meta.life_schema_title_alts]");
  });
});

describe("META-GATE-HOLD bản công khai chưa đạt", () => {
  const isAudit = (request: { system: string }) => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP");
  const rejecting = (finding: Record<string, string[]>) => async (request: { system: string }) => (isAudit(request) ? { ...passed, ...finding } : draft);

  it("AC-12 làm lại SEO mà còn lỗi thì ném, không trả metadata để ghi", async () => {
    generateJson.mockImplementation(rejecting({ description: ["Sai nguyên nhân"] }));
    const existing = { title, description: draft.description, tags: draft.tags, shortTitle: "s", shortDescription: "s" };
    await expect(refreshLifeMetadata({ series, chapter, existing })).rejects.toThrow(/Metadata chưa đạt/u);
  });

  it("AC-4 bản chủ kênh duyệt còn lỗi khuôn sau mọi lượt thì vẫn ném", async () => {
    generateJson.mockImplementation(rejecting({}));
    const reviewedCopy = { title: "Chuyện", description: draft.description, thumbnailText: "CON ĐÓNG CỔNG", thumbnailTextConfront: "CHA TRỞ VỀ", thumbnailTextReversal: "TÔI TRẮNG TAY" };
    await expect(videoMeta({ series, chapter, publication: { ...publication, reviewedCopy } })).rejects.toThrow(/Metadata chưa đạt/u);
  });

  it("AC-13 lượt sửa sau ném lỗi thường thì dùng bản đã có kèm lỗi", async () => {
    generateJson.mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...passed, description: ["Sai nguyên nhân"] }).mockRejectedValueOnce(new Error("schema"));
    const result = await videoMeta({ series, chapter, publication });
    expect(result.metadataIssues?.join(" ")).toContain("Sai nguyên nhân");
  });

  it("AC-13 hết lượt AI thì vẫn ném để video về hàng đợi", async () => {
    generateJson.mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...passed, description: ["Sai"] }).mockRejectedValueOnce(new QuotaExhaustedError("hết lượt"));
    await expect(videoMeta({ series, chapter, publication })).rejects.toThrow("hết lượt");
  });

  it("AC-10 chỉ câu trượt bị loại khỏi danh sách chữ ảnh đã đạt", async () => {
    generateJson.mockImplementation(rejecting({ thumbnailTextReversal: ["Sai người hành động"] }));
    const result = await videoMeta({ series, chapter, publication });
    expect(result.passedCaptionFields).toEqual(["thumbnailText", "thumbnailTextConfront"]);
  });

  it("AC-14 tiêu đề bị thay thì lỗi nói về tiêu đề đang lưu", async () => {
    generateJson.mockImplementation(rejecting({ title: ["Tiêu đề bịa nhân vật"] }));
    const result = await videoMeta({ series, chapter, publication });
    const issues = result.metadataIssues?.join(" ");
    expect(issues).not.toContain("Tiêu đề bịa nhân vật");
    expect(issues).toContain("Dùng số xuất hiện trong truyện");
    expect(issues).toContain("Tiêu đề AI không đạt");
  });
});

describe("META-GATE-HOLD trường metadata rỗng và lỗi chữ ảnh", () => {
  const isAudit = (request: { system: string }) => request.system.includes("KIỂM ĐỊNH ĐỘC LẬP");
  const blank = { ...draft, title: "", description: "  ", thumbnailText: "", thumbnailTextConfront: "", thumbnailTextReversal: "" };
  const always = (copy: typeof draft) => async (request: { system: string }) => (isAudit(request) ? passed : copy);

  it("AC-1 trường rỗng ở lượt đầu vẫn còn lượt sửa", async () => {
    generateJson.mockResolvedValueOnce({ ...draft, thumbnailTextReversal: "" }).mockResolvedValueOnce(passed).mockResolvedValueOnce(draft).mockResolvedValueOnce(passed);
    const result = await videoMeta({ series, chapter, publication });
    expect(result.metadataIssues).toBeUndefined();
    expect(generateJson.mock.calls[2][0].prompt).toContain("Trường đang trống");
  });

  it("AC-1 mọi trường rỗng ở mọi lượt: không ném, giữ chờ chủ kênh với phần ghép được", async () => {
    generateJson.mockImplementation(always(blank));
    const result = await videoMeta({ series, chapter, publication });
    expect(generateJson).toHaveBeenCalledTimes(3);
    expect(result.title).toBe(chapter.title);
    expect(result.description).toContain("Đăng ký kênh");
    expect(result.passedCaptionFields).toEqual([]);
    expect(result.metadataIssues?.join(" ")).toContain("Mô tả: Trường đang trống");
  });

  it("AC-8 lỗi chữ ảnh ghi rõ ảnh nào và không trùng dòng", async () => {
    generateJson.mockImplementation(always({ ...draft, thumbnailText: "A", thumbnailTextConfront: "B", thumbnailTextReversal: "C" }));
    const issues = (await videoMeta({ series, chapter, publication })).metadataIssues ?? [];
    for (const image of ["Ảnh A", "Ảnh B", "Ảnh C"]) expect(issues.some(issue => issue.startsWith(image))).toBe(true);
    expect(new Set(issues).size).toBe(issues.length);
  });
});
