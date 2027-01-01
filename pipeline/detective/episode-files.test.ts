import { execFile } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { episodeKey, episodeTag, removeFiles } from "./episode-files";

vi.mock("node:child_process", () => ({ execFile: vi.fn() }));

type GhCallback = (error: Error | null, output?: { stdout: string }) => void;

const ASSETS_URL = "https://api.github.com/repos/chu/kho/releases/assets";

const LISTED = JSON.stringify({
  assets: [
    { name: "hinh-1.tar", apiUrl: `${ASSETS_URL}/1` },
    { name: "hinh-2.tar", apiUrl: `${ASSETS_URL}/2` },
    { name: "long.mp4", apiUrl: `${ASSETS_URL}/3` },
  ],
});

/** Lệnh xoá file số 1 bị gh báo lỗi cho trước; trả danh sách các lệnh xoá thành công. */
function failFirstDelete(reason: string): string[] {
  const deleted: string[] = [];
  const answer = (_command: string, args: string[], _options: object, done: GhCallback) => {
    const target = args.at(-1) ?? "";
    if (args[0] === "release") {
      done(null, { stdout: LISTED });
    } else if (target.endsWith("/1")) {
      done(new Error(reason));
    } else {
      deleted.push(target);
      done(null, { stdout: "" });
    }
  };
  vi.mocked(execFile).mockImplementation(answer as never);

  return deleted;
}

const isDrawing = (name: string) => name.startsWith("hinh-");

describe("episodeKey", () => {
  it("sửa một chữ thì khoá đổi, chỉ khác kiểu xuống dòng thì giữ", () => {
    const key = episodeKey("# 1. MỞ ĐẦU\nMột câu.");

    expect(key).toMatch(/^[0-9a-f]{10}$/);
    expect(episodeKey("# 1. MỞ ĐẦU\r\nMột câu.")).toBe(key);
    expect(episodeKey("# 1. MỞ ĐẦU\nMột câu khác.")).not.toBe(key);
  });
});

describe("episodeTag", () => {
  it("nhận mã video và tên chạy thử", () => {
    expect(episodeTag("10110")).toBe("video-10110");
    expect(episodeTag("thu-wallace")).toBe("thu-wallace");
  });

  it.each(["", "0", "12a", "thu-", "thu-../x", "thu-A", "video-1", "1 2"])("từ chối %j", (id) => {
    expect(() => episodeTag(id)).toThrow("Mã video");
  });
});

describe("removeFiles", () => {
  afterEach(() => vi.useRealTimers());

  it("file đã mất từ trước thì bỏ qua và xoá tiếp file còn lại", async () => {
    const deleted = failFirstDelete("gh: Not Found (HTTP 404)");

    await removeFiles("video-1", isDrawing);

    expect(deleted).toEqual(["repos/{owner}/{repo}/releases/assets/2"]);
  });

  it("lỗi khác thì vẫn báo", async () => {
    vi.useFakeTimers();
    failFirstDelete("HTTP 403: Forbidden");

    const outcome = expect(removeFiles("video-1", isDrawing)).rejects.toThrow("403");
    await vi.runAllTimersAsync();
    await outcome;
  });
});
