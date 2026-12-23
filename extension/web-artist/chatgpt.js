/**
 * Content script trên chatgpt.com: vẽ ảnh (dán prompt, gửi, chờ ảnh, đổi JPEG) và viết truyện (dán prompt, chờ JSON truyện), báo kết quả về background.
 * Toàn bộ selector DOM chatgpt.com nằm trong SELECTORS dưới đây. Phần dùng chung nằm ở content-common.js (nạp trước file này).
 */

/**
 * Selector DOM chatgpt.com. Trang thật 20/12/2026: ô chat là `div.ProseMirror[contenteditable]`, không còn id `prompt-textarea`.
 * Mỗi selector gồm nhiều phương án (cũ lẫn mới) để ChatGPT đổi DOM nhẹ vẫn chạy; đổi lớn thì chỉ sửa chỗ này.
 */
const SELECTORS = {
  composer: '#prompt-textarea, div.ProseMirror[contenteditable="true"]',
  sendButton: '[data-testid="send-button"], #composer-submit-button, button[aria-label*="Send" i], button[aria-label*="Gửi" i]',
  stopButton: '[data-testid="stop-button"], button[aria-label*="Stop" i], button[aria-label*="Dừng" i]',
  turnImage: "img",
};

/** Hạn chờ ảnh hiện ra. */
const WAIT_IMAGE_MS = 6 * 60_000;
/** Ảnh mới phải giữ nguyên (src + kích thước) ngần này ms (thời gian thực) mới coi là ổn định; trang ẩn bị bóp timer thì đếm lượt poll sẽ sai. */
const STABLE_MS = 10_000;
/** Chữ báo hạn mức/từ chối, không ảnh mới, không đang tạo, kéo dài ngần này ms thì dừng sớm. */
const TEXT_ONLY_MS = 9_000;
const JPEG_STEPS = [{ quality: 0.92, scale: 1 }, { quality: 0.85, scale: 1 }, { quality: 0.8, scale: 0.75 }];
const MAX_UPLOAD_BYTES = 4_000_000;

function describeImage(image) {
  const src = image.currentSrc || image.src;

  return { src, width: image.naturalWidth, height: image.naturalHeight };
}

/** Mọi ảnh đã tải xong trên trang, kèm kích thước gốc. */
function loadedImages() {
  const images = [...document.querySelectorAll(SELECTORS.turnImage)];

  const loaded = images.filter((image) => image.complete && image.naturalWidth > 0);
  const described = loaded.map(describeImage);

  return described;
}

/** Ảnh và chữ có sẵn trước khi gửi prompt — mốc để nhận ra ảnh/chữ mới. */
function snapshotPage() {
  const existingSrcs = loadedImages().map((image) => image.src);
  const knownSrcs = new Set(existingSrcs);

  return { knownSrcs, text: pageText() };
}

/**
 * Chờ ảnh MỚI đứng yên (không còn đang tạo), hoặc câu báo hạn mức/từ chối. Không dựa khung lượt trả lời.
 * @param before - mốc snapshotPage() trước khi gửi
 * @param lib - hàm thuần
 * @returns { image } | { problem: { kind, message } }
 */
async function waitForResult(before, lib) {
  const deadline = Date.now() + WAIT_IMAGE_MS;
  let imageTracker = null;
  let refusalTracker = null;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    const text = lib.newReplyText(before.text, pageText());
    const verdict = lib.classifyReplyText(text);
    const picked = lib.pickNewArtwork(loadedImages(), before.knownSrcs);
    const isGenerating = Boolean(document.querySelector(SELECTORS.stopButton));
    const now = Date.now();

    if (picked && !isGenerating) {
      refusalTracker = null;
      imageTracker = lib.trackStable(imageTracker, `${picked.src}|${picked.width}x${picked.height}`, now);
      if (lib.hasHeldFor(imageTracker, now, STABLE_MS)) {
        return { image: picked };
      }

      continue;
    }

    imageTracker = null;
    const isRefusal = !picked && !isGenerating && verdict !== null;
    refusalTracker = isRefusal ? lib.trackStable(refusalTracker, verdict, now) : null;
    if (lib.hasHeldFor(refusalTracker, now, TEXT_ONLY_MS)) {
      const message = text.trim().slice(0, 300) || "ChatGPT trả lời nhưng không có ảnh";

      return { problem: { kind: verdict, message } };
    }
  }

  return { problem: { kind: "failed", message: "Hết hạn chờ ảnh (6 phút)" } };
}

/** Đổi chuỗi byte sang base64 theo khúc để khỏi tràn stack. */
function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }

  return btoa(binary);
}

function base64ToBlob(base64, type) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type });
}

/**
 * Tải blob ảnh: fetch trong trang, hỏng (CORS) thì nhờ background tải bằng host_permissions.
 * @param src - URL ảnh
 * @returns Blob
 */
async function fetchImageBlob(src) {
  try {
    const imageReply = await fetch(src, { credentials: "include" });
    if (imageReply.ok) {
      return await imageReply.blob();
    }
  } catch (error) {
    console.warn("Web Artist: fetch trong trang lỗi, thử qua background", error);
  }

  const proxied = await chrome.runtime.sendMessage({ type: "fetchImage", url: src });
  if (!proxied?.ok) {
    throw new Error(proxied?.error ?? "không tải được ảnh");
  }

  return base64ToBlob(proxied.base64, proxied.mime);
}

/**
 * Đổi blob sang JPEG, giảm chất lượng/kích thước tới khi ≤ MAX_UPLOAD_BYTES.
 * @param blob - ảnh gốc
 * @returns bytes JPEG
 */
async function toJpegBytes(blob) {
  const bitmap = await createImageBitmap(blob);
  let bytes = null;
  for (const step of JPEG_STEPS) {
    const width = Math.round(bitmap.width * step.scale);
    const height = Math.round(bitmap.height * step.scale);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
    const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: step.quality });
    bytes = new Uint8Array(await jpeg.arrayBuffer());
    if (bytes.length <= MAX_UPLOAD_BYTES) {
      break;
    }
  }
  bitmap.close();

  return bytes;
}

/**
 * Chạy một lượt vẽ và trả kết quả.
 * @param job - { prompt, width, height }
 * @returns { ok: true, base64 } | { ok: false, kind, message }
 */
async function drawOnce(job) {
  const lib = await loadLib();
  const composerReady = await waitFor(() => document.querySelector(SELECTORS.composer), WAIT_COMPOSER_MS);
  if (!composerReady) {
    return { ok: false, kind: "failed", message: "Không thấy ô chat (chưa đăng nhập chatgpt.com hoặc DOM đổi)" };
  }

  const before = snapshotPage();
  const drawPrompt = lib.buildDrawPrompt(job);
  if (!typeIntoComposer(SELECTORS.composer, drawPrompt)) {
    return { ok: false, kind: "failed", message: "Không dán được prompt vào ô chat" };
  }

  await submitComposer(SELECTORS.sendButton, SELECTORS.composer);
  const result = await waitForResult(before, lib);
  if (result.problem) {
    return { ok: false, ...result.problem };
  }

  const blob = await fetchImageBlob(result.image.src);
  const bytes = await toJpegBytes(blob);

  return { ok: true, base64: bytesToBase64(bytes) };
}

/** Selector ChatGPT cho việc viết truyện: cùng ô soạn và nút với việc vẽ. */
const CHATGPT_WRITE = {
  name: "ChatGPT",
  composer: SELECTORS.composer,
  send: SELECTORS.sendButton,
  busy: SELECTORS.stopButton,
  onTick: clickContinueGenerating,
};

/*
 * Việc chữ (tiêu đề, mô tả): nhập prompt, đối chiếu đã đủ, thiếu thì gửi dạng tệp đính kèm, chờ JSON đúng mã lượt.
 * Đường nhập của viết truyện và vẽ ảnh không đổi.
 */

/** Hạn chờ một câu trả lời chữ; ngắn hơn hạn giữ chỗ 15 phút của Studio. */
const WAIT_TEXT_MS = 12 * 60_000;

/** Hạn chờ tệp đính kèm hiện ra và nút gửi sáng. */
const WAIT_UPLOAD_MS = 60_000;

/** Hạn chờ ô soạn trống sau khi gửi. */
const WAIT_SENT_MS = 15_000;

/** Ô chọn tệp của trang. */
const FILE_INPUT = 'input[type="file"]';

/** Hàm thuần của việc chữ, nạp khi cần. */
let textLibPromise = null;
function loadTextLib() {
  if (!textLibPromise) {
    textLibPromise = import(chrome.runtime.getURL("text-lib.mjs"));
  }

  return textLibPromise;
}

/**
 * @param selector - selector ô soạn
 * @returns chữ đang có trong ô soạn
 */
function composerText(selector) {
  const composer = firstMatch(selector);
  if (composer instanceof HTMLTextAreaElement) {
    return composer.value;
  }

  return composer?.textContent ?? "";
}

/**
 * Nhập chữ rồi đối chiếu đủ độ dài và đoạn cuối.
 * @param site - selector của web AI
 * @param prompt - nội dung
 * @param lib - hàm thuần
 * @returns true nếu ô soạn đã nhận đủ
 */
function typeCompletely(site, prompt, lib) {
  typeIntoComposer(site.composer, prompt);

  return lib.isComposerComplete(prompt, composerText(site.composer));
}

/**
 * Trang khoá nút gửi hoặc từ chối tin quá dài thì chữ vẫn nằm trong ô soạn.
 * @param selector - selector ô soạn
 * @returns true nếu ô soạn đã trống, tức tin đã đi
 */
async function confirmSent(selector) {
  const sent = await waitFor(() => composerText(selector).trim().length === 0, WAIT_SENT_MS);

  return Boolean(sent);
}

/**
 * Đính kèm nội dung thành tệp .txt và chờ tên tệp hiện cạnh ô soạn.
 * @param site - selector của web AI
 * @param content - nội dung tệp
 * @param fileName - tên tệp
 * @returns true nếu trang đã nhận tệp
 */
async function attachTextFile(site, content, fileName) {
  const fileInput = firstMatch(FILE_INPUT);
  if (!fileInput) {
    return false;
  }

  const transfer = new DataTransfer();
  transfer.items.add(new File([content], fileName, { type: "text/plain" }));
  fileInput.files = transfer.files;
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  const isShown = () => {
    const composer = firstMatch(site.composer);
    const area = composer?.closest("form") ?? document.body;

    return area.textContent.includes(fileName);
  };

  const shown = await waitFor(isShown, WAIT_UPLOAD_MS);

  return Boolean(shown);
}

/**
 * Gửi prompt dài bằng tệp đính kèm kèm một lời dặn ngắn. Không bấm Enter thay nút: tệp chưa tải xong sẽ bị gửi thiếu.
 * @param job - { prompt, turnId }
 * @param site - selector của web AI
 * @param lib - hàm thuần
 * @returns true nếu đã gửi đủ cả tệp lẫn lời dặn
 */
async function sendAsFile({ prompt, turnId }, site, lib) {
  const fileName = `yeu-cau-${turnId}.txt`;

  typeIntoComposer(site.composer, "");
  const attached = await attachTextFile(site, prompt, fileName);
  if (!attached) {
    return false;
  }

  const note = [
    `Toàn bộ yêu cầu nằm trong tệp đính kèm ${fileName}. Đọc hết tệp tới dòng cuối rồi làm đúng yêu cầu trong đó,`,
    `trả lời theo ĐỊNH DẠNG TRẢ VỀ ghi ở cuối tệp với mã lượt ${turnId}.`,
    `HẾT YÊU CẦU ${turnId}`,
  ].join("\n");
  if (!typeCompletely(site, note, lib)) {
    return false;
  }

  const button = await waitFor(() => {
    const candidate = firstMatch(site.send);

    return candidate && !candidate.disabled ? candidate : null;
  }, WAIT_UPLOAD_MS);
  if (!button) {
    return false;
  }

  button.click();

  return confirmSent(site.composer);
}

/**
 * Chờ JSON đúng mã lượt đứng yên, báo hết lượt, hoặc chữ thường (để Studio từ chối).
 * @param waiting - { baseline, turnId, site, lib }
 * @returns { ok: true, answer } | { ok: false, kind, message }
 */
async function waitForAnswer({ baseline, turnId, site, lib }) {
  const deadline = Date.now() + WAIT_TEXT_MS;
  let tracker = null;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    clickContinueGenerating();
    const current = pageText();
    const now = Date.now();
    const json = lib.envelopeJson(current, turnId);
    const tail = lib.replyAfterSentinel(baseline, current, turnId);
    const observed = json ? `json:${json.length}` : `tail:${tail}`;
    tracker = lib.trackStable(tracker, observed, now);
    const isBusy = Boolean(firstMatch(site.busy));
    const verdict = lib.textVerdict({ json, tail, stableMs: now - tracker.since, isBusy });
    if (verdict === "json") {
      return { ok: true, answer: json };
    }

    if (verdict === "limit") {
      const notice = tail.trim().slice(-300);

      return { ok: false, kind: "limit", message: notice };
    }

    if (verdict === "plain") {
      return { ok: true, answer: tail };
    }
  }

  return { ok: false, kind: "failed", message: `Hết hạn chờ ${site.name} trả lời` };
}

/**
 * Một lượt chữ: không bao giờ gửi bản cụt.
 * @param job - { prompt, turnId }
 * @param site - { name, composer, send, busy }
 * @returns { ok: true, answer } | { ok: false, kind, message }
 */
async function askTextOnPage(job, site) {
  const lib = { ...(await loadLib()), ...(await loadTextLib()) };
  const composerReady = await waitFor(() => firstMatch(site.composer), WAIT_COMPOSER_MS);
  if (!composerReady) {
    return { ok: false, kind: "failed", message: `Không thấy ô chat của ${site.name} (chưa đăng nhập hoặc DOM đổi)` };
  }

  const baseline = pageText();
  const isTyped = typeCompletely(site, job.prompt, lib);
  if (isTyped) {
    await submitComposer(site.send, site.composer);
  }

  const isSentInline = isTyped && (await confirmSent(site.composer));
  const isSent = isSentInline || (await sendAsFile(job, site, lib));
  if (!isSent) {
    typeIntoComposer(site.composer, "");

    return { ok: false, kind: "failed", message: `${site.name} không nhận prompt ${job.prompt.length} ký tự (cả dán lẫn đính kèm tệp) — chưa gửi được` };
  }

  return waitForAnswer({ baseline, turnId: job.turnId, site, lib });
}

registerRunHandlers({
  draw: drawOnce,
  write: (job) => writeOnPage(job, CHATGPT_WRITE),
  text: (job) => askTextOnPage(job, CHATGPT_WRITE),
});
