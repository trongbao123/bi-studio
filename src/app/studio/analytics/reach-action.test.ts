import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestReachReports } from "./reach-action";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(), channel: vi.fn(), auth: vi.fn(), enable: vi.fn(),
}));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorize }));
vi.mock("@/lib/channel-filter", () => ({ viewChannel: mocks.channel, HIDDEN_CHANNELS: new Set(["main"]) }));
vi.mock("@/lib/youtube", () => ({ getYoutubeAuth: mocks.auth, isChannelKey: (key: string) => /^[a-z-]+$/.test(key) }));
vi.mock("@/lib/youtube-analytics", () => ({ enableThumbnailReports: mocks.enable }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorize.mockResolvedValue(true);
  mocks.channel.mockResolvedValue("lich-su");
  mocks.auth.mockResolvedValue({ channelId: "UC-test" });
  mocks.enable.mockResolvedValue("job-id");
});

describe("owner-requested thumbnail reporting", () => {
  it("does not start jobs for unauthenticated requests", async () => {
    mocks.authorize.mockResolvedValue(false);
    expect(await requestReachReports("lich-su")).toContain("đăng nhập");
    expect(mocks.enable).not.toHaveBeenCalled();
  });
  it.each(["main", "chuyen-doi"])("isolates the channel selector and hidden channels (%s)", async channel => {
    expect(await requestReachReports(channel)).toContain("ngoài phạm vi");
    expect(mocks.auth).not.toHaveBeenCalled();
  });
  it("starts only the connected, selected channel's job", async () => {
    expect(await requestReachReports("lich-su")).toContain("Đã bật");
    expect(mocks.enable).toHaveBeenCalledWith("lich-su");
  });
});
