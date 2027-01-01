/** Tự nạp bản extension mới: Chrome không tự nạp code mới của extension tải thủ công. */
import { readActive } from "./core.js";

/** Trên đĩa có bản mới hơn bản đang chạy không; cùng bản, bản cũ hơn hoặc không đọc được tệp đều là không. */
async function hasNewVersionOnDisk() {
  const manifestUrl = chrome.runtime.getURL("manifest.json");
  const manifest = await fetch(manifestUrl, { cache: "no-store" }).then((reply) => reply.json()).catch(() => null);
  const running = chrome.runtime.getManifest().version;
  const onDisk = manifest?.version ?? running;

  return onDisk.localeCompare(running, "en", { numeric: true }) > 0;
}

/**
 * Có nên nạp lại extension lúc này không. Chỉ nạp khi không có việc dở, vì nạp lại làm mất kết nối với tab đang vẽ hoặc viết.
 * Hỏi bận hai lần: vòng lặp có thể vừa nhận việc trong lúc đang đọc bản trên đĩa.
 * @param isLoopBusy - hàm cho biết vòng lặp của worker này có đang chạy không
 * @returns true khi có bản mới hơn và đang rảnh
 */
export async function shouldReload(isLoopBusy) {
  const isBusy = async () => {
    const active = await readActive();

    return isLoopBusy() || Boolean(active);
  };
  if (await isBusy()) {
    return false;
  }

  const hasNewVersion = await hasNewVersionOnDisk();

  return hasNewVersion && !(await isBusy());
}
