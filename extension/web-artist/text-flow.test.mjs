import test from "node:test";
import assert from "node:assert/strict";

function install(replies) {
  const seen = { sent: [], navigations: 0, submitted: [] };
  const data = { webArtistState: { status: "running" } };
  const tab = { id: 7, status: "complete" };
  globalThis.chrome = {
    storage: { local: {
      get: async (keys) => (typeof keys === "string" ? { [keys]: data[keys] } : { ...keys }),
      set: async (values) => { Object.assign(data, values); },
      remove: async (key) => { delete data[key]; },
    } },
    action: { setBadgeText: () => Promise.resolve() },
    windows: { getLastFocused: async () => null, create: async () => ({ id: 1, tabs: [tab] }) },
    tabs: {
      get: async () => tab,
      update: async (_id, change) => {
        if (change.url) {
          seen.navigations += 1;
        }

        return tab;
      },
      sendMessage: async (_id, message) => {
        if (message.type === "text") {
          seen.sent.push(message.job);
        }

        if (message.type === "status") {
          return { state: "done", outcome: { ok: true, answer: `A${seen.sent.length}` } };
        }

        return { ok: true };
      },
    },
  };
  globalThis.fetch = async (url, init) => {
    seen.submitted.push(JSON.parse(init.body));
    const reply = new URL(url).pathname.endsWith("/result") ? replies.shift() : { status: 200, body: { ok: true } };

    return { status: reply.status, json: async () => reply.body };
  };

  return { seen, data };
}

const job = ({ turnId, sameChat = false }) => ({ videoId: 7, turnId, step: 1, title: "T", prompt: `P-${turnId}`, sameChat });

test("AC-2 mỗi lượt một chat mới, lượt sửa dùng lại chat, xong thì xoá việc dở", async () => {
  const { seen, data } = install([
    { status: 200, body: { done: false, job: job({ turnId: "t2", sameChat: true }) } },
    { status: 200, body: { done: false, job: job({ turnId: "t3" }) } },
    { status: 200, body: { done: true } },
  ]);
  const flow = await import("./text-flow.js?a");
  const result = await flow.runTextJob(job({ turnId: "t1" }));
  assert.equal(result.ok, true);
  assert.deepEqual(seen.sent.map((each) => each.turnId), ["t1", "t2", "t3"]);
  assert.equal(seen.navigations, 2);
  assert.deepEqual(seen.submitted.map((each) => [each.turnId, each.answer]), [["t1", "A1"], ["t2", "A2"], ["t3", "A3"]]);
  assert.equal(data.webArtistActiveDraw, undefined);
});

test("AC-8 Studio báo lượt cũ thì bỏ việc", async () => {
  install([{ status: 409, body: { error: "cũ" } }]);
  const flow = await import("./text-flow.js?b");
  assert.equal((await flow.runTextJob(job({ turnId: "t1" }))).abandoned, true);
});
