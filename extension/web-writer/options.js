/** Giữ khớp DEFAULTS trong background.js. */
const DEFAULTS = { geminiUrl: "https://gemini.google.com/u/6/app", geminiModel: "neon medium", chatgptUrl: "" };

const FIELDS = Object.keys(DEFAULTS);

chrome.storage.local.get(DEFAULTS, (saved) => {
  for (const field of FIELDS) {
    document.getElementById(field).value = saved[field];
  }
});

document.getElementById("save").addEventListener("click", () => {
  const entries = FIELDS.map((field) => [field, document.getElementById(field).value.trim()]);
  const values = Object.fromEntries(entries);
  chrome.storage.local.set(values, () => {
    document.getElementById("status").textContent = "Đã lưu.";
  });
});
