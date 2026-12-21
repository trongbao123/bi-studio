/**
 * Content script trên gemini.google.com: viết truyện (dán prompt, gửi, chờ JSON truyện mới), báo kết quả về background.
 * Toàn bộ selector DOM Gemini nằm trong GEMINI dưới đây; chưa kiểm trên trang thật, đổi DOM thì chỉ sửa chỗ này.
 */

/** Hạn chờ menu chọn model mở ra. */
const MODEL_MENU_WAIT_MS = 5000;

/** Nghỉ sau khi chọn model để trang cập nhật. */
const MODEL_MENU_SETTLE_MS = 800;

/** Menu chọn model và các lựa chọn trong đó. */
const MODEL_MENU = "[data-test-id='bard-mode-menu-button'], button.input-area-switch, bard-mode-switcher button, button[aria-haspopup='menu'][class*='mode']";
const MODEL_OPTION = "[role='menuitem'], [role='menuitemradio'], mat-option";

/** Selector Gemini: mỗi mục nhiều phương án để Google đổi DOM nhẹ vẫn chạy. */
const GEMINI = {
  name: "Gemini",
  composer: "rich-textarea .ql-editor, div.ql-editor[contenteditable='true'], div[contenteditable='true'][role='textbox'], div[contenteditable='true'], textarea",
  send: "button.send-button:not([disabled]), button[aria-label*='Send' i]:not([disabled]), button[aria-label*='Gửi' i]:not([disabled]), button[mattooltip*='Send' i]:not([disabled])",
  busy: "button.send-button.stop, button[aria-label*='Stop' i], button[aria-label*='Dừng' i], button[mattooltip*='Stop' i]",
  beforeSend: pickConfiguredModel,
};

/**
 * Chọn model Gemini theo chữ trên menu (vd "neon medium"); không thấy menu hay lựa chọn thì giữ model đang chọn.
 * @param wantedModel - các từ phải có trong tên lựa chọn
 */
async function pickModel(wantedModel) {
  const words = wantedModel.toLowerCase().split(/\s+/).filter(Boolean);
  const matchesModel = (node) => words.every((word) => (node.innerText ?? "").toLowerCase().includes(word));
  const menuButton = document.querySelector(MODEL_MENU);
  if (!menuButton || matchesModel(menuButton)) {
    return;
  }

  menuButton.click();
  await waitFor(() => document.querySelector(MODEL_OPTION), MODEL_MENU_WAIT_MS);
  const choice = [...document.querySelectorAll(MODEL_OPTION)].find(matchesModel);
  if (choice) {
    choice.click();
  } else {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  }

  await sleep(MODEL_MENU_SETTLE_MS);
}

/** Model chủ kênh đã đặt ở tuỳ chọn (rỗng thì giữ model đang chọn). */
let configuredModel = "";

/** Chọn model đã đặt trước khi gửi. */
async function pickConfiguredModel() {
  if (configuredModel) {
    await pickModel(configuredModel);
  }
}

registerRunHandlers({
  write: (job) => {
    configuredModel = job.model ?? "";

    return writeOnPage(job, GEMINI);
  },
});
