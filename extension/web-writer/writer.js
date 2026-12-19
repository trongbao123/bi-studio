/* Chạy bên trong trang Gemini / ChatGPT: dán prompt, gửi, chờ viết xong, lấy câu trả lời gửi về extension. */
"use strict";

/*
 * Bọc trong khối thay vì IIFE: tiêm lại file vào cùng trang không lỗi khai báo trùng
 * (const/function trong khối strict chỉ sống trong khối), còn cờ trên window chặn đăng ký listener hai lần.
 */
{
  const POLL_MS = 2000;
  const SELECTOR_POLL_MS = POLL_MS / 4;
  /** Câu trả lời đứng yên chừng này (ms) thì coi như viết xong. */
  const STABLE_MS = 5000;
  const INPUT_WAIT_MS = 60000;
  const SEND_BUTTON_WAIT_MS = 15000;
  const MODEL_MENU_WAIT_MS = 5000;
  const MODEL_MENU_SETTLE_MS = 800;
  const ANSWER_WAIT_MS = 30 * 60000;
  /** Thông báo hết lượt của web luôn ngắn; câu trả lời dài hơn ngưỡng này là truyện thật dù có chữ "limit". */
  const LIMIT_NOTICE_MAX_CHARS = 600;
  const LIMIT_PATTERN = /(rate limit|quota|usage limit|reached your|limit reached|hết lượt|try again later)/i;
  const STORY_JSON_PATTERN = /"(content|story)"\s*:/;
  const CONTINUE_LABEL_PATTERN = /continue generating|tiếp tục/i;

  /** Nút chỉ hiện dưới câu trả lời khi web đã viết XONG (sao chép / thích). */
  const FINISHED_ACTIONS = [
    "button[data-testid='copy-turn-action-button']", "button[data-testid='good-response-turn-action-button']",
    "copy-button", "thumb-up-button", "button[aria-label*='Copy' i]", "button[aria-label*='Sao chép']",
    "button[mattooltip*='Copy' i]", "button[mattooltip*='Sao chép']",
  ].join(", ");
  const ANSWER_TURN = "article, [data-testid^='conversation-turn'], model-response";

  const GEMINI_EDITORS = ["rich-textarea .ql-editor", "div.ql-editor[contenteditable='true']", "div[contenteditable='true']"];
  const GEMINI_SEND_BUTTONS = ["button.send-button:not([disabled])", "button[aria-label*='Send' i]", "button[aria-label*='Gửi']"];
  const GEMINI_STOP_BUTTON = "button.send-button.stop, button[aria-label*='Stop' i], button[aria-label*='Dừng']";
  const GEMINI_RESPONSE = "model-response";
  const GEMINI_MODEL_MENU = "[data-test-id='bard-mode-menu-button'], button.input-area-switch, bard-mode-switcher button, button[aria-haspopup='menu'][class*='mode']";
  const GEMINI_MODEL_OPTION = "[role='menuitem'], [role='menuitemradio'], mat-option";

  const CHATGPT_COMPOSERS = ["#prompt-textarea", "div[contenteditable='true']", "textarea"];
  const CHATGPT_SEND_BUTTONS = ["button[data-testid='send-button']", "#composer-submit-button"];
  const CHATGPT_STOP_BUTTON = "button[data-testid='stop-button']";
  const CHATGPT_ANSWER = "[data-message-author-role='assistant']";

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * Chờ phần tử đầu tiên khớp một trong các selector.
   * @param {string[]} selectors - danh sách selector theo ưu tiên
   * @param {number} timeoutMs - thời gian chờ tối đa
   * @returns {Promise<Element | null>} null khi hết giờ mà chưa thấy
   */
  async function waitFor(selectors, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = selectors.map((selector) => document.querySelector(selector)).find(Boolean);
      if (found) {
        return found;
      }

      await sleep(SELECTOR_POLL_MS);
    }

    return null;
  }

  /**
   * Chờ phần tử, không thấy thì ném lỗi kèm gợi ý cho chủ kênh.
   * @param {string[]} selectors - danh sách selector theo ưu tiên
   * @param {number} timeoutMs - thời gian chờ tối đa
   * @param {string} missingMessage - lỗi khi không thấy
   * @returns {Promise<Element>}
   * @throws {Error} khi hết giờ mà chưa thấy phần tử
   */
  async function requireElement(selectors, timeoutMs, missingMessage) {
    const element = await waitFor(selectors, timeoutMs);
    if (!element) {
      throw new Error(missingMessage);
    }

    return element;
  }

  /**
   * Gõ chữ vào textarea qua setter gốc để React/Angular nhận thay đổi.
   * @param {HTMLTextAreaElement} field - textarea
   * @param {string} text - nội dung
   */
  function fillTextarea(field, text) {
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    const inputEvent = new Event("input", { bubbles: true });
    const changeEvent = new Event("change", { bubbles: true });

    field.focus();
    nativeSetter.call(field, text);
    field.dispatchEvent(inputEvent);
    field.dispatchEvent(changeEvent);
  }

  /**
   * Gõ chữ vào ô contenteditable (ProseMirror / Quill) bằng lệnh soạn thảo để editor ghi nhận.
   * @param {HTMLElement} field - ô soạn
   * @param {string} text - nội dung
   */
  function fillEditable(field, text) {
    field.focus();
    document.execCommand("selectAll", false);
    document.execCommand("insertText", false, text);
  }

  /**
   * Gõ prompt vào ô soạn bất kể là textarea hay contenteditable.
   * @param {HTMLElement} composer - ô soạn
   * @param {string} prompt - nội dung
   */
  function fillComposer(composer, prompt) {
    if (composer instanceof HTMLTextAreaElement) {
      fillTextarea(composer, prompt);
      return;
    }

    fillEditable(composer, prompt);
  }

  /**
   * Lấy chữ câu trả lời: ưu tiên khối code cuối có JSON truyện, không thì toàn bộ chữ.
   * @param {Element} container - phần tử chứa câu trả lời cuối
   * @returns {string}
   */
  function answerText(container) {
    const codeTexts = [...container.querySelectorAll("pre code, pre, code")].map((block) => block.textContent ?? "");
    const storyJson = codeTexts.reverse().find((text) => STORY_JSON_PATTERN.test(text));

    return storyJson ?? container.innerText;
  }

  /**
   * Web đã viết xong câu trả lời: hiện hàng nút sao chép/thích, không còn nút Dừng, chữ đứng yên đủ lâu.
   * @param {Element | null} container - câu trả lời cuối
   * @param {() => boolean} isBusy - hàm báo web còn đang viết
   * @param {number} stableSince - mốc chữ đứng yên (ms)
   * @returns {boolean}
   * @remarks Cửa sổ thu nhỏ làm Chrome vẽ chậm nên không tin riêng việc chữ đứng yên.
   */
  function isAnswerSettled(container, isBusy, stableSince) {
    const turn = container?.closest(ANSWER_TURN) ?? container;
    const hasFinishedActions = Boolean(turn?.querySelector(FINISHED_ACTIONS));
    const isStable = Date.now() - stableSince >= STABLE_MS;

    return hasFinishedActions && isStable && !isBusy();
  }

  /**
   * Ném lỗi nếu câu trả lời chỉ là thông báo hết lượt của web.
   * @param {string} text - câu trả lời
   * @throws {Error} khi web báo hết lượt
   */
  function assertNotLimitNotice(text) {
    const isShortNotice = text.length < LIMIT_NOTICE_MAX_CHARS;
    if (isShortNotice && LIMIT_PATTERN.test(text)) {
      throw new Error(`hết lượt: ${text.slice(0, 200)}`);
    }
  }

  /**
   * Chờ web viết xong rồi trả chữ câu trả lời.
   * @param {() => Element | null} lastAnswer - hàm trả câu trả lời mới nhất (null khi web chưa bắt đầu)
   * @param {() => boolean} isBusy - hàm báo web còn đang viết
   * @param {() => void} [onTick] - việc làm mỗi nhịp (vd bấm "Tiếp tục viết")
   * @returns {Promise<string>}
   * @throws {Error} khi web báo hết lượt hoặc quá {@link ANSWER_WAIT_MS}
   */
  async function waitForAnswer(lastAnswer, isBusy, onTick) {
    const deadline = Date.now() + ANSWER_WAIT_MS;
    let previousText = "";
    let stableSince = Date.now();
    while (Date.now() < deadline) {
      await sleep(POLL_MS);
      onTick?.();
      const container = lastAnswer();
      const text = container ? answerText(container) : "";
      if (text !== previousText) {
        previousText = text;
        stableSince = Date.now();
        continue;
      }

      if (text && isAnswerSettled(container, isBusy, stableSince)) {
        assertNotLimitNotice(text);
        return text;
      }
    }

    throw new Error("quá thời gian chờ web trả lời");
  }

  /**
   * Hàm trả câu trả lời mới xuất hiện sau khi gửi (bỏ qua các câu trả lời đã có trước đó).
   * @param {string} answerSelector - selector của một câu trả lời
   * @returns {() => Element | null}
   */
  function newAnswerWatcher(answerSelector) {
    const existingCount = document.querySelectorAll(answerSelector).length;

    return () => {
      const answers = [...document.querySelectorAll(answerSelector)];
      return answers.length > existingCount ? answers.at(-1) : null;
    };
  }

  /**
   * Chọn model Gemini theo chữ trên menu (vd "neon medium"); không thấy menu hay lựa chọn thì giữ model đang chọn.
   * @param {string} wantedModel - các từ phải có trong tên lựa chọn
   */
  async function pickGeminiModel(wantedModel) {
    const words = wantedModel.toLowerCase().split(/\s+/).filter(Boolean);
    const matchesModel = (node) => words.every((word) => (node.innerText ?? "").toLowerCase().includes(word));
    const menuButton = document.querySelector(GEMINI_MODEL_MENU);
    if (!menuButton || matchesModel(menuButton)) {
      return;
    }

    menuButton.click();
    await waitFor([GEMINI_MODEL_OPTION], MODEL_MENU_WAIT_MS);
    const choice = [...document.querySelectorAll(GEMINI_MODEL_OPTION)].find(matchesModel);
    if (choice) {
      choice.click();
    } else {
      const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
      document.body.dispatchEvent(escape);
    }
    await sleep(MODEL_MENU_SETTLE_MS);
  }

  /**
   * Viết trên Gemini app (gemini.google.com).
   * @param {string} prompt - prompt đầy đủ
   * @param {string} [model] - chữ nhận ra model trên menu; bỏ trống thì giữ model đang chọn
   * @returns {Promise<string>} câu trả lời
   */
  async function writeOnGemini(prompt, model) {
    const editor = await requireElement(GEMINI_EDITORS, INPUT_WAIT_MS, "không thấy ô nhập Gemini (chưa đăng nhập acc phụ?)");

    if (model) {
      await pickGeminiModel(model);
    }

    const lastAnswer = newAnswerWatcher(GEMINI_RESPONSE);

    fillEditable(editor, prompt);
    const sendButton = await requireElement(GEMINI_SEND_BUTTONS, SEND_BUTTON_WAIT_MS, "không thấy nút gửi Gemini");
    sendButton.click();
    const isBusy = () => Boolean(document.querySelector(GEMINI_STOP_BUTTON));

    return waitForAnswer(lastAnswer, isBusy);
  }

  /** Bấm "Tiếp tục viết" của ChatGPT nếu nút đang hiện. */
  function clickChatGptContinue() {
    const continueButton = [...document.querySelectorAll("button")].find((button) => CONTINUE_LABEL_PATTERN.test(button.innerText ?? ""));
    continueButton?.click();
  }

  /**
   * Viết trên ChatGPT.
   * @param {string} prompt - prompt đầy đủ
   * @returns {Promise<string>} câu trả lời
   */
  async function writeOnChatGpt(prompt) {
    const composer = await requireElement(CHATGPT_COMPOSERS, INPUT_WAIT_MS, "không thấy ô nhập ChatGPT (chưa đăng nhập?)");
    const lastAnswer = newAnswerWatcher(CHATGPT_ANSWER);

    fillComposer(composer, prompt);
    const sendButton = await requireElement(CHATGPT_SEND_BUTTONS, SEND_BUTTON_WAIT_MS, "không thấy nút gửi ChatGPT");
    sendButton.click();
    const isBusy = () => Boolean(document.querySelector(CHATGPT_STOP_BUTTON));

    return waitForAnswer(lastAnswer, isBusy, clickChatGptContinue);
  }

  /**
   * Gửi câu trả lời của web về service worker.
   * @param {string} answer - chữ câu trả lời
   */
  function reportAnswer(answer) {
    chrome.runtime.sendMessage({ type: "web-answer", ok: true, answer });
  }

  /**
   * Báo service worker lượt viết hỏng để nó chuyển sang web kế.
   * @param {unknown} error - lỗi khi viết
   */
  function reportFailure(error) {
    const reason = String(error?.message ?? error);
    chrome.runtime.sendMessage({ type: "web-answer", ok: false, error: reason });
  }

  /**
   * Nhận lệnh viết từ service worker, trả câu trả lời (hoặc lỗi) qua message "web-answer".
   * @param {{ type?: string, site?: string, prompt?: string, model?: string }} message - lệnh từ background.js
   */
  function onWriteRequest(message) {
    if (message?.type !== "write") {
      return;
    }

    const writing = message.site === "gemini" ? writeOnGemini(message.prompt, message.model) : writeOnChatGpt(message.prompt);
    writing.then(reportAnswer, reportFailure);
  }

  if (!window.__biWebWriter) {
    window.__biWebWriter = true;
    chrome.runtime.onMessage.addListener(onWriteRequest);
  }
}
