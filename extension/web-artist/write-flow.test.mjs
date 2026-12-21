import test from "node:test";
import assert from "node:assert/strict";

/** Kho chrome.storage.local giả: get nhận khoá hoặc đối tượng mặc định, như API thật. */
function fakeStorage(initial = {}) {
  const data = { ...initial };

  return {
    data,
    async get(keys) {
      if (typeof keys === "string") {
        return keys in data ? { [keys]: data[keys] } : {};
      }

      return Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, key in data ? data[key] : fallback]));
    },
    async set(values) {
      Object.assign(data, values);
    },
    async remove(key) {
      delete data[key];
    },
  };
}

/**
 * Dựng chrome giả: tab "web AI" trả lời lệnh write bằng kịch bản `script` (mỗi phần tử là outcome của một lượt, theo thứ tự).
 * @param script - danh sách outcome content script trả lần lượt cho các lệnh write
 * @param storage - kho storage
 * @returns { sent } — các lệnh write đã gửi (kèm URL tab lúc gửi)
 */
function installChrome(script, storage, calls) {
  const sent = [];
  const acks = [];
  const tab = { id: 7, status: "complete", url: "" };
  const finished = new Map();
  let turn = 0;
  const hooks = { statusReply: (token) => ({ state: "done", outcome: finished.get(token) }) };
  const statusReply = (token) => hooks.statusReply(token);
  globalThis.chrome = {
    storage: { local: storage },
    action: { setBadgeText: async () => undefined },
    alarms: { clear: async () => undefined },
    windows: { getLastFocused: async () => null, create: async ({ url }) => { tab.url = url; return { id: 1, tabs: [tab] }; } },
    tabs: {
      get: async () => tab,
      update: async (_id, change) => { if (change.url) tab.url = change.url; return tab; },
      sendMessage: async (_id, message) => {
        if (message.type === "ping") return { ok: true };
        if (message.type === "write") {
          sent.push({ url: tab.url, prompt: message.job.prompt, token: message.token });
          finished.set(message.token, script[turn]);
          turn += 1;
          return { ok: true };
        }
        if (message.type === "status") return statusReply(message.token);
        if (message.type === "ack") {
          acks.push({ token: message.token, resultCalls: calls.filter((call) => call.path.endsWith("/result")).length, active: structuredClone(storage.data.webArtistActiveDraw) });
        }
        return { ok: true };
      },
    },
  };

  return { sent, acks, hooks };
}

/** fetch giả cho Studio: ghi lại mọi lời gọi và trả lời /result theo hàng đợi. */
function installStudio(resultReplies, calls) {
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: JSON.parse(init.body) });
    if (path === "/api/web-writer/result") {
      const reply = resultReplies.shift();

      return { status: reply.status, json: async () => reply.body };
    }

    return { status: 200, json: async () => ({ ok: true }) };
  };
}

const job = { chapterId: 12, title: "Mưa cuối thu", prompt: "HỒI ĐẦU" };
const storyOutcome = (text) => ({ ok: true, answer: text });
const failure = (kind, message) => ({ ok: false, kind, message });

async function freshFlow(script, resultReplies, activeRecord, status = "running") {
  const storage = fakeStorage({ webArtistState: { status }, ...(activeRecord ? { webArtistActiveDraw: activeRecord } : {}) });
  const calls = [];
  const { sent, acks, hooks } = installChrome(script, storage, calls);
  installStudio(resultReplies, calls);
  const flow = await import(`./write-flow.js?${Math.random()}`);

  return { flow, sent, calls, storage, acks, hooks };
}

test("AC-4 Gemini viết hai hồi trong cùng khung chat, hồi kế dùng prompt Studio giao, xong thì xoá việc dở", async () => {
  const replies = [{ status: 200, body: { done: false, prompt: "VIẾT TIẾP", words: 900 } }, { status: 200, body: { done: true, words: 5200 } }];
  const { flow, sent, calls, storage } = await freshFlow([storyOutcome("J1"), storyOutcome("J2")], replies);

  const result = await flow.writeStory(job);

  assert.deepEqual(result, { ok: true, words: 5200 });
  assert.deepEqual(sent.map((each) => each.prompt), ["HỒI ĐẦU", "VIẾT TIẾP"]);
  assert.match(sent[0].url, /gemini\.google\.com/);
  assert.deepEqual(calls.filter((call) => call.path.endsWith("/result")).map((call) => [call.body.part, call.body.answer, call.body.site]), [[1, "J1", "gemini"], [2, "J2", "gemini"]]);
  assert.equal(storage.data.webArtistActiveDraw, undefined);
});

test("AC-4 Gemini hỏng thì báo event site-failed rồi viết lại từ hồi đầu trên ChatGPT", async () => {
  const { flow, sent, calls } = await freshFlow([failure("failed", "Không thấy ô chat"), storyOutcome("J1")], [{ status: 200, body: { done: true, words: 4000 } }]);

  const result = await flow.writeStory(job);

  assert.equal(result.ok, true);
  assert.deepEqual(sent.map((each) => [each.prompt, new URL(each.url).hostname]), [["HỒI ĐẦU", "gemini.google.com"], ["HỒI ĐẦU", "chatgpt.com"]]);
  const event = calls.find((call) => call.path === "/api/web-writer/event");
  assert.deepEqual([event.body.chapterId, event.body.site, event.body.part], [12, "gemini", 1]);
});

test("AC-4 cả hai web hỏng thì bỏ chương; cả hai hết lượt thì báo limit để dừng", async () => {
  const both = await freshFlow([failure("failed", "a"), failure("failed", "b")], []);
  const failed = await both.flow.writeStory(job);
  assert.equal(failed.ok, false);
  assert.equal(failed.kind, "failed");
  assert.match(failed.message, /gemini: a \| chatgpt: b/);

  const limits = await freshFlow([failure("limit", "hết lượt"), failure("limit", "hết lượt")], []);
  assert.equal((await limits.flow.writeStory(job)).kind, "limit");
});

test("AC-7 Studio trả 409 thì bỏ chương ngay, không đổi sang ChatGPT", async () => {
  const { flow, sent } = await freshFlow([storyOutcome("J1"), storyOutcome("J2")], [{ status: 409, body: { error: "đang khoá", abandoned: true } }]);

  const result = await flow.writeStory(job);

  assert.equal(result.abandoned, true);
  assert.equal(sent.length, 1);
});

test("AC-4 Studio từ chối hồi (422 quá ngắn) thì tính là web hỏng và viết lại trên web kế", async () => {
  const replies = [{ status: 422, body: { error: "quá ngắn" } }, { status: 200, body: { done: true, words: 4100 } }];
  const { flow, sent } = await freshFlow([storyOutcome("ngắn"), storyOutcome("J1")], replies);

  const result = await flow.writeStory(job);

  assert.equal(result.ok, true);
  assert.equal(sent.length, 2);
});

test("AC-5 worker dậy lại giữa lượt viết: đọc việc dở trong storage, lấy kết quả theo token đã giao và gửi hồi tiếp", async () => {
  const record = { kind: "write", job, siteIndex: 0, part: 2, token: "w:12:2:1", tabId: 7, startedAt: Date.now(), isOpened: true, failures: [], words: 900 };
  const { flow, sent, calls } = await freshFlow([], [{ status: 200, body: { done: true, words: 5000 } }], record);
  globalThis.chrome.tabs.sendMessage = async (_id, message) => (message.type === "status" ? { state: "done", outcome: storyOutcome("J2") } : { ok: true });

  const result = await flow.resumeWrite(record);

  assert.equal(result.ok, true);
  assert.equal(sent.length, 0);
  assert.equal(calls.find((call) => call.path.endsWith("/result")).body.part, 2);
});

test("WEB-EXT-ONE-F1 chỉ ack kết quả ở content script SAU khi Studio nhận hồi; phiên hết hạn (401) thì không ack và giữ việc dở để gửi lại", async () => {
  const { flow, acks, storage, sent } = await freshFlow([storyOutcome("J1")], [{ status: 401, body: null }]);

  await assert.rejects(flow.writeStory(job), /Đăng nhập Studio/);

  assert.equal(acks.length, 0);
  assert.equal(storage.data.webArtistActiveDraw.part, 1);
  assert.equal(sent.length, 1);
});

test("WEB-EXT-ONE-F1 xong hồi 1 thì bản ghi lưu đủ prompt hồi kế và hồi mới TRƯỚC khi ack hồi cũ; ack luôn sau lần gửi /result", async () => {
  const replies = [{ status: 200, body: { done: false, prompt: "VIẾT TIẾP", words: 900 } }, { status: 200, body: { done: true, words: 5200 } }];
  const { flow, acks } = await freshFlow([storyOutcome("J1"), storyOutcome("J2")], replies);

  await flow.writeStory(job);

  assert.equal(acks[0].resultCalls, 1);
  assert.equal(acks[0].active.part, 2);
  assert.equal(acks[0].active.pendingPrompt, "VIẾT TIẾP");
  assert.equal(acks[1].resultCalls, 2);
});

test("WEB-EXT-ONE-F1 worker dậy lại sau khi nhận prompt hồi kế (chưa giao): giao đúng prompt hồi kế, không viết lại từ hồi 1", async () => {
  const record = { kind: "write", job, siteIndex: 0, part: 2, token: "w:12:1:1", tabId: 7, startedAt: Date.now(), isOpened: true, failures: [], words: 900, pendingPrompt: "VIẾT TIẾP" };
  const { flow, sent, calls } = await freshFlow([storyOutcome("J2")], [{ status: 200, body: { done: true, words: 5000 } }], record);

  const result = await flow.resumeWrite(record);

  assert.equal(result.ok, true);
  assert.deepEqual(sent.map((each) => each.prompt), ["VIẾT TIẾP"]);
  assert.equal(calls.find((call) => call.path.endsWith("/result")).body.part, 2);
});

test("WEB-EXT-ONE-F2 trạng thái Dừng trước khi gửi prompt thì không mở web, không viết", async () => {
  const { flow, sent, storage } = await freshFlow([storyOutcome("J1")], [], undefined, "stopped");

  const result = await flow.writeStory(job);

  assert.equal(result.stopped, true);
  assert.equal(sent.length, 0);
  assert.equal(storage.data.webArtistActiveDraw, undefined);
});

test("WEB-EXT-ONE-F2 bấm Dừng khi đang chờ web viết thì dừng sạch: không gửi hồi về Studio, xoá việc dở", async () => {
  const { flow, calls, storage, hooks } = await freshFlow([storyOutcome("J1")], [{ status: 200, body: { done: true, words: 1 } }]);
  let polls = 0;
  hooks.statusReply = () => {
    polls += 1;
    storage.data.webArtistState = { status: "stopped" };

    return polls > 1 ? { state: "done", outcome: storyOutcome("J1") } : { state: "running" };
  };

  const result = await flow.writeStory(job);

  assert.equal(result.stopped, true);
  assert.equal(calls.filter((call) => call.path.endsWith("/result")).length, 0);
  assert.equal(storage.data.webArtistActiveDraw, undefined);
});

test("WEB-EXT-ONE-minor Studio hỏng 3 lần liên tiếp không tính là web hỏng: không báo event, không đổi sang ChatGPT, giữ việc dở", async () => {
  const down = { status: 503, body: { error: "down" } };
  const { flow, sent, calls, storage, acks } = await freshFlow([storyOutcome("J1"), storyOutcome("J2")], [down, down, down]);

  const result = await flow.writeStory(job);

  assert.equal(result.ok, false);
  assert.equal(result.kind, "studio");
  assert.equal(sent.length, 1);
  assert.equal(calls.some((call) => call.path === "/api/web-writer/event"), false);
  assert.equal(acks.length, 0);
  assert.ok(storage.data.webArtistActiveDraw);
});

test("WEB-EXT-ONE-R2-F1 resume sau hạn 30 phút mà kết quả đã xong: gửi hồi về Studio, không báo web hỏng, không đổi web", async () => {
  const record = { kind: "write", job, siteIndex: 0, part: 2, token: "w:12:2:1", tabId: 7, startedAt: Date.now() - 31 * 60_000, isOpened: true, failures: [], words: 900 };
  const { flow, sent, calls, hooks } = await freshFlow([], [{ status: 200, body: { done: true, words: 5000 } }], record);
  hooks.statusReply = () => ({ state: "done", outcome: storyOutcome("J2") });

  const result = await flow.resumeWrite(record);

  assert.equal(result.ok, true);
  assert.equal(sent.length, 0);
  assert.equal(calls.filter((call) => call.path.endsWith("/result")).length, 1);
  assert.equal(calls.some((call) => call.path === "/api/web-writer/event"), false);
});

test("WEB-EXT-ONE-R2-F1 quá hạn mà web vẫn đang viết thì mới tính hết hạn", async () => {
  const record = { kind: "write", job, siteIndex: 1, part: 1, token: "w:12:1:1", tabId: 7, startedAt: Date.now() - 31 * 60_000, isOpened: true, failures: [{ site: "gemini", kind: "failed", message: "x" }], words: 0 };
  const { flow, calls, hooks } = await freshFlow([], [], record);
  hooks.statusReply = () => ({ state: "running" });

  const result = await flow.resumeWrite(record);

  assert.equal(result.ok, false);
  assert.match(result.message, /gemini: x \| chatgpt: Hết hạn/);
  assert.equal(calls.filter((call) => call.path.endsWith("/result")).length, 0);
});

test("WEB-EXT-ONE-R2-F4 bấm Dừng ngay khi web vừa viết xong hồi: hồi đó vẫn được gửi về Studio rồi mới dừng", async () => {
  const { flow, calls, hooks, storage } = await freshFlow([storyOutcome("J1")], [{ status: 200, body: { done: false, prompt: "TIẾP", words: 900 } }]);
  hooks.statusReply = () => {
    storage.data.webArtistState = { status: "stopped" };

    return { state: "done", outcome: storyOutcome("J1") };
  };

  const result = await flow.writeStory(job);

  assert.equal(result.stopped, true);
  assert.equal(calls.filter((call) => call.path.endsWith("/result")).length, 1);
});
