/** Giữ khớp DEFAULTS trong background.js. */
const DEFAULTS = { studioUrl: "https://bistudio.vercel.app" };

const input = document.getElementById("studioUrl");
const saved = document.getElementById("saved");

chrome.storage.local.get(DEFAULTS).then((settings) => {
  input.value = settings.studioUrl;
});

document.getElementById("save").addEventListener("click", async () => {
  const studioUrl = input.value.trim().replace(/\/+$/, "") || DEFAULTS.studioUrl;
  const granted = await chrome.permissions.request({ origins: [`${new URL(studioUrl).origin}/*`] }).catch(() => false);

  await chrome.storage.local.set({ studioUrl });
  saved.textContent = granted ? "Đã lưu" : "Đã lưu (chưa cấp quyền cho địa chỉ này)";
});
