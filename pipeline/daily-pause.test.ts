import { beforeEach, describe, expect, it, vi } from "vitest";
import { runDaily } from "./daily";
import { buildHistoryVideo, historyAuto } from "./history-script";
import { renderVideo } from "./render";
import { compileSeries } from "./compile";

const mocks = vi.hoisted(() => ({
  paused: vi.fn(),
  dataStore: vi.fn(),
  websub: vi.fn(),
  publicComment: vi.fn(),
  creditComment: vi.fn(),
  companionComment: vi.fn(),
  rotate: vi.fn(),
}));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.paused }));
vi.mock("@/db", () => ({ db: mocks.dataStore }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/crew/stale-jobs", () => ({ closeStaleCrewJobs: vi.fn(async () => 0) }));
vi.mock("@/lib/websub", () => ({ ensureWebsub: mocks.websub }));
vi.mock("./comment", () => ({ commentOnPublished: mocks.publicComment, postPendingCreditComments: mocks.creditComment }));
vi.mock("./companion-comment", () => ({ commentOnLegacyCompanionShorts: mocks.companionComment }));
vi.mock("./schedule", () => ({ rotateSchedule: mocks.rotate }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.websub.mockResolvedValue("ok");
  mocks.publicComment.mockResolvedValue(undefined);
  mocks.creditComment.mockResolvedValue(undefined);
  mocks.companionComment.mockResolvedValue(undefined);
  mocks.rotate.mockResolvedValue(undefined);
});

describe("daily AI admission", () => {
  it("leaves automatically dispatched render jobs unclaimed", async () => {
    mocks.paused.mockResolvedValue(true);
    await renderVideo(7);
    await historyAuto(9);
    await buildHistoryVideo(7);
    await compileSeries(9);
    expect(mocks.dataStore).not.toHaveBeenCalled();
  });

  it.each(["global pause", "maintenance workflow", "unavailable flag"])("runs non-AI maintenance during %s", async (reason) => {
    mocks.paused.mockResolvedValue(reason === "global pause");
    if (reason === "unavailable flag") mocks.paused.mockRejectedValue(new Error("settings unavailable"));
    await runDaily(reason === "maintenance workflow");
    expect(mocks.dataStore).not.toHaveBeenCalled();
    expect(mocks.websub).toHaveBeenCalledOnce();
    expect(mocks.publicComment).toHaveBeenCalledOnce();
    expect(mocks.creditComment).toHaveBeenCalledOnce();
    expect(mocks.companionComment).toHaveBeenCalledOnce();
    expect(mocks.rotate).toHaveBeenCalledOnce();
  });
});
