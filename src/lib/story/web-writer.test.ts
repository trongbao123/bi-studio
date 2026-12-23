import { describe, expect, it } from "vitest";
import { claimNextWebWrite, isWebWriteLeaseFresh, lifeWritesOnWeb, parseWebAnswer, webStoryAutoApproves, webWritePrompt } from "./web-writer";
import { WEB_WRITE_LEASE_MS, WEB_WRITE_OPENING_INSTRUCTION } from "./constants/web-writer.constant";

describe("web writer", () => {
  it("AC-W1 prompt asks the web AI for one JSON object with title and content", () => {
    const prompt = webWritePrompt("Viết truyện theo dàn ý.");

    expect(prompt.startsWith("Viết truyện theo dàn ý.")).toBe(true);
    expect(prompt).toContain("\"title\"");
    expect(prompt).toContain("\"content\"");
  });

  it("AC-W2 a chapter claimed less than the lease ago is not handed out again", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const claimedAt = new Date(now.getTime() - WEB_WRITE_LEASE_MS + 1000);

    expect(isWebWriteLeaseFresh(claimedAt, now)).toBe(true);
  });

  it("AC-W2 an expired claim frees the chapter for another try", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const claimedAt = new Date(now.getTime() - WEB_WRITE_LEASE_MS - 1000);

    expect(isWebWriteLeaseFresh(claimedAt, now)).toBe(false);
  });
});

describe("web answers are checked before saving", () => {
  const longContent = Array.from({ length: 400 }, () => "chữ").join(" ");

  it("AC-W5 a web answer without JSON is refused", () => {
    expect(() => parseWebAnswer("Gemini đã nói")).toThrow("JSON");
  });

  it("AC-W5 a JSON part that is too short is refused", () => {
    expect(() => parseWebAnswer(JSON.stringify({ content: "Ông Thịnh năm nay 66 tuổi." }))).toThrow("ngắn");
  });

  it("AC-W5 a complete JSON part is accepted", () => {
    const story = parseWebAnswer(`Gemini đã nói\n${JSON.stringify({ title: "Tên", content: longContent })}`);

    expect(story.title).toBe("Tên");
  });

  it("AC-W6 daily leaves life chapters to the web writer only when the owner switches it on", () => {
    expect(lifeWritesOnWeb({ LIFE_WRITER_SOURCE: "web" })).toBe(true);
    expect(lifeWritesOnWeb({})).toBe(false);
  });

  it("AC-W7 finished web stories wait for the owner unless auto-approve is on", () => {
    expect(webStoryAutoApproves({ WEB_WRITER_AUTO_APPROVE: "1" })).toBe(true);
    expect(webStoryAutoApproves({})).toBe(false);
  });
});

describe("WEB-EXT-ONE-F5 extension chỉ nhận chương khi web là nguồn viết", () => {
  it("không đặt LIFE_WRITER_SOURCE=web thì không giao việc và không đụng DB", async () => {
    await expect(claimNextWebWrite({})).resolves.toBeNull();
  });
});

describe("lời mở truyện viết trên web", () => {
  it("AC-7 prompt dặn lời chào không đứng trước hay chen giữa câu thoại mở đầu và phần dẫn của nó", () => {
    const prompt = webWritePrompt("Viết truyện theo dàn ý.");
    expect(WEB_WRITE_OPENING_INSTRUCTION).toMatch(/lời chào kênh[^.]*sau đoạn mở đầu/u);
    expect(WEB_WRITE_OPENING_INSTRUCTION).toMatch(/không đứng trước[^.]*chen giữa/u);
    expect(prompt).toContain(WEB_WRITE_OPENING_INSTRUCTION);
  });
});
