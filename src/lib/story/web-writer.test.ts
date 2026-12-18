import { describe, expect, it } from "vitest";
import { isWebWriteLeaseFresh, webWritePrompt } from "./web-writer";
import { WEB_WRITE_LEASE_MS } from "./constants/web-writer.constant";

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
