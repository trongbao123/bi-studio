import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoticeKind } from "./NoticeKind.enum";
import { announceOwner } from "./owner-notice";

const notify = vi.hoisted(() => vi.fn());

vi.mock("@/lib/notify", async (importOriginal) => ({ ...(await importOriginal<object>()), notify }));

const title = "Án <kín> & lạ";
const link = "https://ma-ton-studio.vercel.app/videos/42";

describe("AC-8 AC-10 [YC-2] tin nhắn cho chủ kênh", () => {
  beforeEach(() => {
    notify.mockReset().mockResolvedValue(true);
  });

  it.each([
    [NoticeKind.Finished, "đã dựng xong, chờ bạn duyệt"],
    [NoticeKind.Failed, "dựng hỏng, cần bạn xem"],
    [NoticeKind.CoverChanged, "đã đổi bìa"],
    [NoticeKind.CoverNeedsOwner, "bìa vẫn lệch, cần bạn xem"],
    [NoticeKind.TitleNeedsOwner, "tiêu đề bị lượt soát chê, cần bạn xem"],
  ])("loại %s nói đúng việc, kèm link, tiêu đề đã thoát ký tự HTML", async (kind, wording) => {
    await announceOwner({ kind, videoId: 42, title });

    const [[text]] = notify.mock.calls;
    expect(text).toContain("Án &lt;kín&gt; &amp; lạ");
    expect(text).toContain(wording);
    expect(text).toContain(link);
  });

  it("gửi tin treo thì bước đi tiếp sau 10 giây", async () => {
    vi.useFakeTimers();
    notify.mockReturnValue(new Promise(() => undefined));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const settled = vi.fn();

    const sending = announceOwner({ kind: NoticeKind.Finished, videoId: 42, title }).then(settled);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    await sending;

    expect(settled).toHaveBeenCalled();
    log.mockRestore();
    vi.useRealTimers();
  });

  it("gửi tin hỏng không làm hỏng bước", async () => {
    notify.mockRejectedValue(new Error("mạng đứt"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(announceOwner({ kind: NoticeKind.Finished, videoId: 42, title })).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
