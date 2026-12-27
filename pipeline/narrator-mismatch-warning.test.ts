import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const where = vi.fn(async () => undefined);
  const set = vi.fn(() => ({ where }));
  return { where, set, notify: vi.fn(async () => true), isRecorded: false };
});
vi.mock("./recorded-narration", () => ({ hasRecordedNarration: async () => mocks.isRecorded }));
vi.mock("@/db", () => ({ db: () => ({ update: () => ({ set: mocks.set }) }) }));
vi.mock("@/lib/notify", () => ({ notify: mocks.notify, WEB_URL: "https://test.invalid" }));

import { warnFemaleFirstPersonNarration } from "./narrator-mismatch-warning";

const FEMALE_FIRST_PERSON = "Chồng tôi mất sớm, tôi năm nay 68 tuổi. Con trai tôi đòi sổ đỏ.";
const THIRD_PERSON = "Bà Lài lặng lẽ ngồi bên hiên.\nBà viết: Ngày 14. Tôi không ký.";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isRecorded = false;
});

it("CH42-VOICE AC-8 [YC-1] video có bản thu của chủ kênh: không báo người dẫn là giọng nam", async () => {
  mocks.isRecorded = true;

  const warned = await warnFemaleFirstPersonNarration({ videoId: 7, chapterNumber: 42, content: FEMALE_FIRST_PERSON });

  expect(warned).toBe(false);
  expect(mocks.notify).not.toHaveBeenCalled();
});

describe("VOICE-NORTH AC-7 [YC-5] cảnh báo không chặn khi chương ngôi tôi của nhân vật nữ", () => {
  it("chương có vẻ ngôi tôi của nữ: ghi meta + báo chủ kênh đúng một lần, không ném lỗi", async () => {
    const warned = await warnFemaleFirstPersonNarration({ videoId: 7, chapterNumber: 12, content: FEMALE_FIRST_PERSON });

    expect(warned).toBe(true);
    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(mocks.notify).toHaveBeenCalledTimes(1);
    expect(mocks.notify).toHaveBeenCalledWith(expect.stringContaining("Chương 12"));
    expect(mocks.notify).toHaveBeenCalledWith(expect.stringContaining("ngôi ba"));
  });

  it("đã cảnh báo trước đó (meta có cờ): không ghi, không báo lại", async () => {
    const warned = await warnFemaleFirstPersonNarration({ videoId: 7, chapterNumber: 12, content: FEMALE_FIRST_PERSON, previousWarning: "đã báo" });

    expect(warned).toBe(false);
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("chương ngôi ba (ch10128): không cảnh báo", async () => {
    const warned = await warnFemaleFirstPersonNarration({ videoId: 7, chapterNumber: 12, content: THIRD_PERSON });

    expect(warned).toBe(false);
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("hàng chương thiếu nội dung (mô phỏng fixture cũ của render): cảnh báo là phụ, không làm hỏng lượt dựng", async () => {
    const missingContent = undefined as unknown as string;

    await expect(warnFemaleFirstPersonNarration({ videoId: 7, chapterNumber: 12, content: missingContent })).resolves.toBe(false);
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
