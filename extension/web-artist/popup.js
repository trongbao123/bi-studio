const STATE_KEY = "webArtistState";
const LABELS = { running: "Đang chạy", stopped: "Đã dừng", idle: "Hết việc", error: "Lỗi" };

function render(state) {
  const current = state ?? { status: "stopped", done: 0, total: 0, lastError: "" };
  document.getElementById("status").textContent = LABELS[current.status] ?? current.status;
  document.getElementById("progress").textContent = current.total > 0 ? `Ảnh: ${current.done}/${current.total}` : "";
  document.getElementById("error").textContent = current.lastError ?? "";
}

async function refresh() {
  const stored = await chrome.storage.local.get(STATE_KEY);
  render(stored[STATE_KEY]);
}

document.getElementById("start").addEventListener("click", () => chrome.runtime.sendMessage({ type: "start" }));
document.getElementById("stop").addEventListener("click", () => chrome.runtime.sendMessage({ type: "stop" }));
document.getElementById("options").addEventListener("click", (event) => {
  event.preventDefault();
  chrome.runtime.openOptionsPage();
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes[STATE_KEY]) {
    render(changes[STATE_KEY].newValue);
  }
});
refresh();
