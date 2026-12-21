import { SETTINGS_DEFAULTS } from "./lib.mjs";

const TEXT_FIELDS = ["studioUrl", "geminiUrl", "geminiModel", "chatgptUrl"];
const saved = document.getElementById("saved");
const writeEnabled = document.getElementById("writeEnabled");

chrome.storage.local.get(SETTINGS_DEFAULTS).then((settings) => {
  for (const field of TEXT_FIELDS) {
    document.getElementById(field).value = settings[field];
  }

  writeEnabled.checked = Boolean(settings.writeEnabled);
});

document.getElementById("save").addEventListener("click", async () => {
  const entries = TEXT_FIELDS.map((field) => [field, document.getElementById(field).value.trim()]);
  const values = Object.fromEntries(entries);
  values.studioUrl = values.studioUrl.replace(/\/+$/, "") || SETTINGS_DEFAULTS.studioUrl;
  const granted = await chrome.permissions.request({ origins: [`${new URL(values.studioUrl).origin}/*`] }).catch(() => false);

  await chrome.storage.local.set({ ...values, writeEnabled: writeEnabled.checked });
  saved.textContent = granted ? "Đã lưu" : "Đã lưu (chưa cấp quyền cho địa chỉ này)";
});
