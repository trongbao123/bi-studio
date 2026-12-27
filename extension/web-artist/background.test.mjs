import test from "node:test";
import assert from "node:assert/strict";

const MINUTE_MS = 60_000;
const WATCH = "web-artist-watch";
const STATE = "webArtistState";
const SETTLE_TICKS = 5_000;
const WARMUP_TICKS = 50;

const realSetTimeout = globalThis.setTimeout;
const realNow = Date.now;

test.afterEach(() => {
  globalThis.setTimeout = realSetTimeout;
  Date.now = realNow;
});

/** Đồng hồ giả: mỗi setTimeout nhảy thẳng tới hạn, để các quãng chờ của vòng lặp không tốn thời gian thật. */
function installClock(startAt) {
  const clock = { now: startAt };
  Date.now = () => clock.now;
  globalThis.setTimeout = (run, ms = 0) => {
    clock.now += ms;
    setImmediate(run);

    return 0;
  };

  return clock;
}

function fakeStorage(initial) {
  const data = { ...initial };

  return {
    data,
    async get(keys) {
      if (typeof keys === "string") {
        return keys in data ? { [keys]: structuredClone(data[keys]) } : {};
      }

      return Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, key in data ? data[key] : fallback]));
    },
    async set(values) {
      Object.assign(data, structuredClone(values));
    },
    async remove(key) {
      delete data[key];
    },
  };
}

function listenerSlot() {
  const listeners = [];

  return { listeners, addListener: (listener) => listeners.push(listener) };
}

function installChrome(storage, tabReply) {
  const tab = { id: 7, status: "complete", url: "" };
  const events = { alarm: listenerSlot(), startup: listenerSlot(), installed: listenerSlot(), message: listenerSlot(), connect: listenerSlot() };
  const notices = [];
  globalThis.chrome = {
    storage: { local: storage },
    action: { setBadgeText: async () => undefined },
    alarms: { create: async () => undefined, clear: async () => undefined, onAlarm: events.alarm },
    notifications: { create: async (notice) => { notices.push(notice.message); } },
    runtime: { onStartup: events.startup, onInstalled: events.installed, onMessage: events.message, onConnect: events.connect },
    windows: { getLastFocused: async () => null, create: async () => ({ id: 1, tabs: [tab] }) },
    tabs: { get: async () => tab, update: async () => tab, sendMessage: async (_id, message) => tabReply(message) },
  };

  return { events, notices };
}

const ok = (body) => ({ status: 200, body });
const idleStudio = () => ok({ job: null, waiting: 0 });
const failingStudio = (status) => () => ({ status, body: { error: "Failed query" } });
const offlineStudio = () => null;
const drawingTab = (message) => (message.type === "status" ? { state: "done", outcome: { ok: true, base64: "aGk=" } } : { ok: true });
const refusingTab = (message) => (message.type === "draw" ? { ok: false } : { ok: true });

/** Dựng service worker mới với chrome/Studio giả; `studio.answer` đổi được giữa chừng. */
async function boot({ state, answer = idleStudio, tabReply = drawingTab, storage = fakeStorage(state ? { [STATE]: state } : {}), now = 1_000_000 }) {
  const clock = installClock(now);
  const chrome = installChrome(storage, tabReply);
  const studio = { answer, calls: [] };
  globalThis.fetch = async (url) => {
    const path = new URL(url).pathname;
    studio.calls.push(path);
    const reply = studio.answer(path);
    if (!reply) {
      throw new TypeError("Failed to fetch");
    }

    return { status: reply.status, json: async () => reply.body };
  };
  await import(`./background.js?${Math.random()}`);
  const readState = () => storage.data[STATE];
  const settle = async () => {
    for (let tick = 0; tick < SETTLE_TICKS; tick += 1) {
      await new Promise((resolve) => setImmediate(resolve));
      if (tick > WARMUP_TICKS && readState()?.status !== "running") {
        return;
      }
    }

    assert.fail("vòng lặp không dừng");
  };
  const watch = async (afterMs = 0) => {
    clock.now += afterMs;
    for (const listener of chrome.events.alarm.listeners) {
      await listener({ name: WATCH });
    }

    await settle();
  };
  const install = async () => {
    for (const listener of chrome.events.installed.listeners) {
      await listener();
    }

    await settle();
  };

  const press = (type) => {
    for (const listener of chrome.events.message.listeners) {
      listener({ type }, {}, () => undefined);
    }
  };
  const command = async (type) => {
    press(type);
    await settle();
  };

  return { clock, storage, studio, readState, watch, install, press, command, notices: chrome.notices };
}

const retryIn = (worker) => worker.readState().retryAt - worker.clock.now;

test("Studio HTTP 500: dừng tạm, alarm canh tự chạy lại sau 3 phút rồi giãn 6 phút", async () => {
  const worker = await boot({ answer: failingStudio(500) });
  await worker.watch();
  assert.equal(worker.readState().status, "error");
  assert.ok(retryIn(worker) > 2 * MINUTE_MS && retryIn(worker) <= 3 * MINUTE_MS);

  const callsBefore = worker.studio.calls.length;
  await worker.watch(MINUTE_MS);
  assert.equal(worker.studio.calls.length, callsBefore, "chưa tới giờ thì không gọi Studio");

  await worker.watch(2 * MINUTE_MS);
  assert.ok(worker.studio.calls.length > callsBefore, "tới giờ thì tự chạy lại");
  assert.equal(worker.readState().retryCount, 2);
  assert.ok(retryIn(worker) > 5 * MINUTE_MS && retryIn(worker) <= 6 * MINUTE_MS);
  assert.equal(worker.notices.length, 1, "chỉ báo một lần cho cả chuỗi thử lại");
});

test("lỗi mạng: cũng tự thử lại", async () => {
  const worker = await boot({ answer: offlineStudio });
  await worker.watch();
  assert.equal(worker.readState().status, "error");
  assert.ok(worker.readState().retryAt > worker.clock.now);
});

test("chạy lại được thì đếm thử lại về 0", async () => {
  const worker = await boot({ answer: failingStudio(503) });
  await worker.watch();
  worker.studio.answer = idleStudio;
  await worker.watch(3 * MINUTE_MS);
  assert.equal(worker.readState().status, "idle");
  assert.equal(worker.readState().retryCount, 0);
});

for (const status of [401, 403]) {
  test(`Studio HTTP ${status}: cần người, không tự chạy lại`, async () => {
    const worker = await boot({ answer: failingStudio(status) });
    await worker.watch();
    const calls = worker.studio.calls.length;
    await worker.watch(60 * MINUTE_MS);
    assert.equal(worker.readState().status, "error");
    assert.equal(worker.studio.calls.length, calls);
  });
}

test("trạng thái kẹt từ bản cũ (Studio lỗi, đã thử) tự hồi phục", async () => {
  const stuck = { status: "error", stoppedByUser: false, lastError: "Studio lỗi, đã thử 3 lần: Studio trả HTTP 500: Failed query" };
  const worker = await boot({ state: stuck });
  await worker.watch();
  assert.equal(worker.readState().status, "idle");
});

test("lỗi cần người lưu từ bản cũ vẫn đứng yên", async () => {
  const worker = await boot({ state: { status: "error", stoppedByUser: false, lastError: "Hết hạn mức ChatGPT: limit" } });
  await worker.watch();
  assert.equal(worker.readState().status, "error");
  assert.equal(worker.studio.calls.length, 0);
});

test("người bấm Dừng thì alarm và việc cập nhật extension đều không tự chạy", async () => {
  const stopped = { status: "error", stoppedByUser: true, retryAt: 1, lastError: "Studio lỗi, đã thử 3 lần: x" };
  const worker = await boot({ state: stopped });
  await worker.watch(60 * MINUTE_MS);
  await worker.install();
  assert.equal(worker.studio.calls.length, 0);
});

const oneImage = (uploadStatus) => (path) => {
  if (path === "/api/web-artist/next") {
    return ok({ job: { videoId: 1, file: "a.jpg", prompt: "p", done: 0, total: 3 } });
  }

  return path === "/api/web-artist/image" ? { status: uploadStatus, body: {} } : idleStudio();
};

test("đẩy ảnh lỗi máy chủ 3 lần liên tiếp: tự thử lại sau", async () => {
  const worker = await boot({ answer: oneImage(500) });
  await worker.watch();
  assert.match(worker.readState().lastError, /3 lỗi liên tiếp/);
  assert.ok(worker.readState().retryAt > worker.clock.now);
});

test("tab ChatGPT từ chối 3 lần liên tiếp (giao diện đổi): cần người", async () => {
  const worker = await boot({ answer: oneImage(200), tabReply: refusingTab });
  await worker.watch();
  assert.match(worker.readState().lastError, /3 lỗi liên tiếp/);
  assert.equal(worker.readState().retryAt, 0);
});

/** Tab giả đếm số lượt vẽ đã giao cho ChatGPT. */
function countingTab() {
  const counter = { draws: 0 };
  counter.reply = (message) => {
    counter.draws += Number(message.type === "draw");

    return drawingTab(message);
  };

  return counter;
}

async function watchForADay(worker) {
  for (let round = 0; round < (24 * 60) / 3; round += 1) {
    await worker.watch(3 * MINUTE_MS);
  }
}

test("đẩy ảnh lỗi máy chủ kéo dài: chỉ tự thử lại một chu kỳ rồi chờ người, cả ngày không vẽ quá 6 ảnh", async () => {
  const tab = countingTab();
  const worker = await boot({ answer: oneImage(502), tabReply: tab.reply });
  await watchForADay(worker);
  assert.equal(tab.draws, 6);
  assert.equal(worker.readState().status, "error");
  assert.equal(worker.readState().retryAt, 0);
  assert.match(worker.readState().lastError, /đã tự thử lại.*bấm Bắt đầu/);
  assert.equal(worker.notices.filter((notice) => /đã tự thử lại/.test(notice)).length, 1);

  await worker.command("start");
  assert.equal(tab.draws, 9, "người bấm Bắt đầu thì đếm lại từ đầu");
});

test("trần lượt vẽ vẫn giữ khi /next lỗi chen giữa và worker bị dựng lại", async () => {
  const tab = countingTab();
  let asks = 0;
  const flaky = (path) => {
    if (path !== "/api/web-artist/next") {
      return oneImage(500)(path);
    }

    asks += 1;

    return asks % 5 === 1 || asks % 5 === 2 ? oneImage(500)(path) : { status: 500, body: {} };
  };
  let worker = await boot({ answer: flaky, tabReply: tab.reply });
  for (let round = 0; round < 40; round += 1) {
    worker = await boot({ answer: flaky, tabReply: tab.reply, storage: worker.storage, now: worker.clock.now });
    await worker.watch(30 * MINUTE_MS);
  }

  assert.equal(tab.draws, 6);
  assert.equal(worker.readState().retryAt, 0);
});

test("đẩy được một ảnh thì đếm lỗi đẩy ảnh về 0, chỉ /next giao việc thì không", async () => {
  const stuck = { status: "idle", uploadFailures: 5 };
  const failing = await boot({ state: stuck, answer: oneImage(500) });
  await failing.watch();
  assert.equal(failing.readState().uploadFailures, 6);

  let uploads = 0;
  const onceThenIdle = (path) => {
    if (path === "/api/web-artist/next") {
      return uploads ? idleStudio() : oneImage(200)(path);
    }

    uploads += Number(path === "/api/web-artist/image");

    return oneImage(200)(path);
  };
  const healthy = await boot({ state: stuck, answer: onceThenIdle });
  await healthy.watch();
  assert.equal(healthy.readState().uploadFailures, 0);
});

test("worker bị tắt lúc đang đợi: worker mới đọc storage, chưa tới giờ thì đứng, tới giờ thì chạy", async () => {
  const before = await boot({ answer: failingStudio(500) });
  await before.watch();
  const after = await boot({ storage: before.storage, now: before.clock.now });
  await after.watch(MINUTE_MS);
  assert.equal(after.studio.calls.length, 0);
  await after.watch(3 * MINUTE_MS);
  assert.equal(after.readState().status, "idle");
});

test("bấm Dừng lúc đang đợi thử lại thì không tự chạy nữa", async () => {
  const worker = await boot({ answer: failingStudio(500) });
  await worker.watch();
  const calls = worker.studio.calls.length;
  await worker.command("stop");
  await worker.watch(60 * MINUTE_MS);
  assert.equal(worker.readState().status, "stopped");
  assert.equal(worker.studio.calls.length, calls);
});

test("bấm Dừng đúng lúc vòng lặp đang ghi lỗi tạm: lệnh Dừng không bị đè", async () => {
  const worker = await boot({ answer: failingStudio(500) });
  const write = worker.storage.set;
  let pressed = false;
  worker.storage.set = async (values) => {
    if (!pressed && values[STATE]?.status === "error") {
      pressed = true;
      worker.press("stop");
      for (let tick = 0; tick < WARMUP_TICKS; tick += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    await write.call(worker.storage, values);
  };
  await worker.watch();
  for (let tick = 0; tick < WARMUP_TICKS * 3; tick += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }

  assert.equal(pressed, true);
  assert.equal(worker.readState().stoppedByUser, true);
  assert.equal(worker.readState().status, "stopped");
});

test("cập nhật extension: trạng thái kẹt của bản 0.2.0 tự hồi phục", async () => {
  const stuck = { status: "error", stoppedByUser: false, lastError: "Studio lỗi, đã thử 3 lần: Studio trả HTTP 500: Failed query" };
  const worker = await boot({ state: stuck });
  await worker.install();
  assert.equal(worker.readState().status, "idle");
});

test("cập nhật extension lúc đang hết hạn mức: vẫn đứng yên chờ người", async () => {
  const worker = await boot({ state: { status: "error", stoppedByUser: false, retryAt: 0, lastError: "Hết hạn mức ChatGPT: limit" } });
  await worker.install();
  assert.equal(worker.readState().status, "error");
  assert.equal(worker.studio.calls.length, 0);
});
