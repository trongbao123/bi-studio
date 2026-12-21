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
function installChrome(script, storage) {
  const sent = [];
  const tab = { id: 7, status: "complete", url: "" };
  const finished = new Map();
  let turn = 0;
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
        if (message.type === "status") return { state: "done", outcome: finished.get(message.token) };
        return { ok: true };
      },
    },
  };

  return { sent };
}

/** fetch giả cho Studio: ghi lại mọi lời gọi và trả lời /result theo hàng đợi. */
function installStudio(resultReplies) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: JSON.parse(init.body) });
    if (path === "/api/web-writer/result") {
      const reply = resultReplies.shift();

      return { status: reply.status, json: async () => reply.body };
    }

    return { status: 200, json: async () => ({ ok: true }) };
  };

  return calls;
}

const job = { chapterId: 12, title: "Mưa cuối thu", prompt: "HỒI ĐẦU" };
const storyOutcome = (text) => ({ ok: true, answer: text });
const failure = (kind, message) => ({ ok: false, kind, message });

async function freshFlow(script, resultReplies, activeRecord) {
  const storage = fakeStorage(activeRecord ? { webArtistActiveDraw: activeRecord } : {});
  const { sent } = installChrome(script, storage);
  const calls = installStudio(resultReplies);
  const flow = await import(`./write-flow.js?${Math.random()}`);

  return { flow, sent, calls, storage };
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
