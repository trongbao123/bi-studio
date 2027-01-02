import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failureStage, type StageContext } from "./stages";

const startSecondAttempt = vi.hoisted(() => vi.fn());

vi.mock("./episode-files", async (importOriginal) => ({ ...(await importOriginal<object>()), listFiles: vi.fn().mockResolvedValue([]) }));
vi.mock("./retry", async (importOriginal) => ({ ...(await importOriginal<object>()), startSecondAttempt }));

const desk = {
  release: vi.fn(),
  fail: vi.fn(),
  failUnclaimed: vi.fn(),
  announceFailure: vi.fn(),
};
const context = { desk, videoId: "42", tag: "video-42", key: "k", runId: "1" } as unknown as StageContext;

describe("AC-9 [YC-2] báo chủ kênh khi dựng hỏng", () => {
  beforeEach(() => {
    vi.stubEnv("HUY", "");
    vi.stubEnv("NEEDS", "{}");
    startSecondAttempt.mockReset().mockResolvedValue(undefined);
    desk.release.mockReset().mockResolvedValue(true);
    desk.fail.mockReset().mockResolvedValue(true);
    desk.failUnclaimed.mockReset().mockResolvedValue(false);
    desk.announceFailure.mockReset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("lượt đầu hỏng còn tự thử lại thì không nhắn", async () => {
    vi.stubEnv("LAN", "1");

    await failureStage(context);

    expect(startSecondAttempt).toHaveBeenCalled();
    expect(desk.announceFailure).not.toHaveBeenCalled();
  });

  it("lượt hai hỏng và ghi được hàng thì nhắn một tin", async () => {
    vi.stubEnv("LAN", "2");

    await failureStage(context);

    expect(desk.announceFailure).toHaveBeenCalledTimes(1);
  });

  it("bước dựng đã ghi failed trước đó, lượt báo hỏng ghi trúng 0 hàng vẫn hỏi để nhắn đúng một lần", async () => {
    vi.stubEnv("LAN", "2");
    desk.fail.mockResolvedValue(false);

    await failureStage(context);

    expect(desk.announceFailure).toHaveBeenCalledTimes(1);
  });

  it("không gọi được lượt hai mà báo hỏng ghi được thì nhắn", async () => {
    vi.stubEnv("LAN", "1");
    startSecondAttempt.mockRejectedValue(new Error("gh hỏng"));
    desk.failUnclaimed.mockResolvedValue(true);

    await failureStage(context);

    expect(desk.announceFailure).toHaveBeenCalledTimes(1);
  });
});
