import { summarizeProgress } from "./lib.mjs";
import { retryNoticeOf } from "./retry-lib.mjs";

const STATE_KEY = "webArtistState";
const LABELS = { running: "Đang chạy", stopped: "Đã dừng", idle: "Hết việc", error: "Lỗi" };
const EMPTY_STATE = { status: "stopped", done: 0, total: 0, storiesDone: 0, write: null, lastError: "" };

function render(state) {
  const current = state ?? EMPTY_STATE;
  const lines = summarizeProgress(current);
  document.getElementById("status").textContent = LABELS[current.status] ?? current.status;
  document.getElementById("progress").textContent = lines.imageLine;
  document.getElementById("writing").textContent = lines.writeLine;
  document.getElementById("stories").textContent = lines.doneLine;
  document.getElementById("advice").textContent = retryNoticeOf(current);
  document.getElementById("error").textContent = lines.errorLine;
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
