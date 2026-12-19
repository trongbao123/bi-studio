/** Studio vừa mở: báo cho extension đi tìm chương cần viết. */
chrome.runtime.sendMessage({ type: "studio-open", origin: location.origin });
