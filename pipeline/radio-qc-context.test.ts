import { beforeEach, describe, expect, it, vi } from "vitest";
import { QcPromptKey } from "@/lib/prompts/enums/QcPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { remasterVideo } from "./remaster";

const review = vi.hoisted(() => vi.fn(() => Promise.reject(new Error("dừng sau khi nhận đầu vào QC"))));

vi.mock("@/db", () => {
  const row = { id: 1, youtubeVideoId: null, chapterId: 2, seriesId: 3, assets: { "long.mp4": 9 }, visualFormat: "radio", meta: { title: "Bà Sen", qcReturn: { note: "xem lại đoạn đầu" } }, channel: "chuyen-doi", genre: "chuyen-doi-song" };

  return { db: () => ({ select: () => ({ from: () => ({ where: () => Promise.resolve([row]) }) }) }) };
});
vi.mock("@/lib/story/visual-format", () => ({ usesRadioFormat: () => true }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: () => Promise.resolve() }));
vi.mock("@/lib/crew/publish-policy", () => ({ publishPolicy: () => Promise.resolve("approve") }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: () => Promise.resolve() }));
vi.mock("./release", () => ({ downloadReleaseAsset: () => Promise.resolve(), ensureRelease: () => Promise.resolve(1), uploadAsset: () => Promise.resolve(1) }));
vi.mock("./ffmpeg", () => ({ duration: () => Promise.resolve(100), ffmpeg: () => Promise.resolve() }));
vi.mock("./crew/revision", () => ({ reviewFinalExport: review, videoQcFromRevision: () => ({}) }));

describe("bối cảnh QC radio", () => {
  beforeEach(() => {
    review.mockClear();
  });

  it("AC-1 remaster gửi đúng bối cảnh radio như lượt dựng và requc", async () => {
    await expect(remasterVideo(1)).rejects.toThrow(/đầu vào QC/);
    const context = ["Bà Sen", promptText(QcPromptKey.RadioContext), "xem lại đoạn đầu"].join("\n");
    expect(review).toHaveBeenCalledWith(expect.objectContaining({ radio: true, context }));
  });
});
