import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { installPromptPack } from "@/lib/prompts/store";
import { fixturePlaybook } from "../../../tests/fixtures/life-meta-playbook";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { replayMetadata } from "./replay";

vi.mock("@/lib/ai", () => ({ textProvider: () => { throw new Error("không được gọi AI dòng lệnh"); } }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(() => Promise.resolve([])), withCrewLessons: ({ text }: { text: string }) => text }));
vi.mock("@/lib/youtube", () => ({ loadLifeMetadataChannel: vi.fn() }));

const series = { id: 1, title: "Kênh", genre: "Chuyện đời", channel: "chuyen-doi" } as unknown as Series;
const chapter = {
  number: 3,
  title: "Vợ Chồng Sống Chung 20 Năm, Đêm Ấy Chị Đọc Tin Nhắn Trong Điện Thoại Chồng",
  content: "Vợ chồng sống chung 20 năm. Chị nhìn thấy tin nhắn trong điện thoại chồng. Vợ cũ trở về, chồng giấu tin nhắn lạ.",
} as unknown as Chapter;
const source = { series, chapter, publication: { playbook: fixturePlaybook, channel: { name: "Kênh", url: "https://www.youtube.com/@kenh" } } };

const draft = (thumbnailText: string) => ({
  title: "20 năm sống chung, vợ đọc tin nhắn trong điện thoại chồng",
  titleAlternatives: ["Phương án 2", "Phương án 3"],
  description: "Chị nhìn thấy tin nhắn trong điện thoại chồng. Họ đã sống chung 20 năm. Liệu chị có dám hỏi anh?",
  tags: ["vợ cũ trở về", "chồng bỏ vợ", "người chồng bội bạc"],
  shortTitle: "short #shorts",
  shortDescription: "d",
  shortScript: "s",
  thumbnailCast: "cast",
  thumbnailText,
  thumbnailTextConfront: "CHỒNG GIẤU TIN NHẮN LẠ",
  thumbnailTextReversal: "VỢ ĐỌC TIN NHẮN LẠ",
  thumbnailPrompt: "p",
  thumbnailPromptConfront: "p",
  thumbnailPromptReversal: "p",
  characterLook: "look",
});
const passed = { title: [], description: [], thumbnailText: [], thumbnailTextConfront: [], thumbnailTextReversal: [], timestampLabels: [] };
const rejected = { ...passed, thumbnailText: ["Mẹ ép tái hợp không có trong lời kể"] };
const badDraft = draft("MẸ ÉP TÁI HỢP");

beforeEach(() => installPromptPack({
  ...buildFixturePack(),
  [LifePromptKey.RoleSingle]: { list: ["vợ", "chồng", "mẹ", "con"] },
  [LifePromptKey.RoleCompound]: { list: [] },
  [LifePromptKey.RoleSynonyms]: { list: [] },
  [LifePromptKey.RoleShortForms]: { list: [] },
  [LifePromptKey.RoleNonPairs]: { list: [] },
}));
afterEach(() => installPromptPack(buildFixturePack()));

describe("AC-2 phát lại lifeMeta bằng câu trả lời đã lưu", () => {
  it("chưa có câu nào: chờ bước sinh", async () => {
    const outcome = await replayMetadata({ source, answers: [] });
    expect(outcome.step).toMatchObject({ index: 0, job: "seo" });
    expect(outcome.result).toBeUndefined();
  });

  it("1 câu: chờ bước kiểm định", async () => {
    const outcome = await replayMetadata({ source, answers: [draft("VỢ CŨ TRỞ VỀ")] });
    expect(outcome.step).toMatchObject({ index: 1, job: "fact-check" });
  });

  it("đạt ngay vòng 1: ra metadata có dấu đạt", async () => {
    const outcome = await replayMetadata({ source, answers: [draft("VỢ CŨ TRỞ VỀ"), passed] });
    expect(outcome.result?.lifePublicationAudit?.status).toBe("passed");
    expect(outcome.result?.metadataIssues).toBeUndefined();
  });

  it("3 câu, vòng 2 đang chờ kiểm: tín hiệu chờ không bị hiểu thành metadata hỏng", async () => {
    const outcome = await replayMetadata({ source, answers: [badDraft, rejected, badDraft] });
    expect(outcome.result).toBeUndefined();
    expect(outcome.step).toMatchObject({ index: 3, job: "fact-check" });
  });

  it("AC-3 6 câu đều trượt: bản tốt nhất kèm lỗi để giữ video", async () => {
    const outcome = await replayMetadata({ source, answers: [badDraft, rejected, badDraft, rejected, badDraft, rejected] });
    expect(outcome.result?.metadataIssues?.join(" ")).toContain("Mẹ ép tái hợp");
    expect(outcome.result?.lifePublicationAudit).toBeUndefined();
  });
});
