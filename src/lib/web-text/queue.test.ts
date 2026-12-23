import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { WEB_TEXT_LEASE_MS, WEB_TEXT_WAIT_LIMIT_MS } from "./constants/web-text.constant";
import { WebTextStatus } from "./enums/WebTextStatus.enum";
import { claimNextWebText, recordWebTextFailure, requestCliFallback, submitWebText, type WebTextQueueDeps } from "./queue";
import { preparedWebMeta, releaseWebTextAfterRender, waitingWebTextVideoIds, webTextProgress } from "./records";
import { contentDigestOf, renderCacheTag, storyHashOf } from "./candidate";
import { WebTextConflictError } from "./web-text-conflict-error";
import type { WebTextCandidate, WebTextRecord, WebTextStore } from "./web-text.types";

const NOW = new Date("2026-12-23T00:00:00Z");

const candidate = (patch: Partial<WebTextCandidate> = {}): WebTextCandidate => ({
  videoId: 7, status: "queued", youtubeVideoId: null, durationSec: null, meta: null, chapterId: 3, chapterTitle: "Chương", content: "Truyện đời.",
  contentDigest: contentDigestOf(patch.content ?? "Truyện đời."), hasStory: true, elderProfile: null, chapterUpdatedAt: NOW, channel: "chuyen-doi", genre: "Chuyện đời", episodeChapters: 0, ...patch,
});

function memoryStore(candidates: WebTextCandidate[]) {
  const records = new Map<number, WebTextRecord>();
  const leases = new Map<number, number>();
  const state = { enabled: true };
  const copy = (record: WebTextRecord) => structuredClone(record);
  const store: WebTextStore = {
    isEnabled: () => Promise.resolve(state.enabled),
    listCandidates: vi.fn((ids?: number[]) => Promise.resolve(candidates.filter((row) => row.status === "queued" && (!ids || ids.includes(row.videoId))).map((row) => ({
      ...row, content: "", contentDigest: contentDigestOf(row.content), hasStory: row.content.trim().length > 0,
    })))),
    listRecords: vi.fn((ids: number[]) => Promise.resolve([...records.values()].filter((record) => ids.includes(record.videoId)).map(copy))),
    loadStories: vi.fn((ids: number[]) => Promise.resolve(new Map(candidates.filter((row) => ids.includes(row.videoId)).map((row) => [row.videoId, row.content])))),
    findRecord(videoId) { const record = records.get(videoId); return Promise.resolve(record ? copy(record) : null); },
    insertRecord(record) { records.set(record.videoId, copy(records.get(record.videoId) ?? record)); return Promise.resolve(); },
    replaceRecord({ record, expectedRevision }) {
      if (records.get(record.videoId)?.revision !== expectedRevision) {
        return Promise.resolve(false);
      }

      records.set(record.videoId, copy(record));
      return Promise.resolve(true);
    },
    deleteRecord(videoId) { records.delete(videoId);  return Promise.resolve(); },
    claimLease({ videoId, now }) {
      const held = leases.get(videoId);
      if (held !== undefined && now.getTime() - held < WEB_TEXT_LEASE_MS) {
        return Promise.resolve(false);
      }

      leases.set(videoId, now.getTime());
      return Promise.resolve(true);
    },
    refreshLease({ videoId, now }) { leases.set(videoId, now.getTime());  return Promise.resolve(); },
    releaseLease(videoId) { leases.delete(videoId);  return Promise.resolve(); },
  };

  return { store, records, leases, state };
}

const schema = z.object({ ok: z.string() });

function setup({ candidates = [candidate()], steps = 2 }: { candidates?: WebTextCandidate[]; steps?: number } = {}) {
  const memory = memoryStore(candidates);
  const clock = { now: NOW };
  let turn = 0;
  const dispatch = vi.fn(() => Promise.resolve(true));
  const replay = vi.fn(({ answers }: { source: unknown; answers: readonly unknown[] }) => Promise.resolve((answers.length >= steps
    ? { result: { title: "T", answers: answers.length } }
    : { step: { index: answers.length, job: answers.length % 2 ? "fact-check" : "seo", system: "SYS", prompt: `P${answers.length}`, schema } })));
  const loadSource = vi.fn((row: WebTextCandidate) => Promise.resolve(row));
  const deps = { store: memory.store, now: () => clock.now, loadSource, replay, dispatch, newTurnId: () => `turn${++turn}` } as unknown as WebTextQueueDeps;

  return { ...memory, deps, dispatch, clock, replay, loadSource, candidates };
}

function recordOf(records: Map<number, WebTextRecord>): WebTextRecord {
  const record = records.get(7);
  if (!record) {
    throw new Error("chưa có bản ghi");
  }

  return record;
}

const envelope = ({ code, data = { ok: "x" } }: { code: string; data?: unknown }) => JSON.stringify({ bi_answer: code, data });
const later = (ms: number) => new Date(NOW.getTime() + ms);

let context: ReturnType<typeof setup>;
beforeEach(() => { context = setup(); });

describe("AC-1 giao việc chữ", () => {
  it("video đời queued chưa có metadata: có việc, video bị chặn render", async () => {
    const { job } = await claimNextWebText(context.deps);
    expect(job).toMatchObject({ videoId: 7, turnId: "turn1", step: 1, sameChat: false });
    expect(job?.prompt).toContain("P0");
    expect(job?.prompt).toContain("turn1");
    expect(job?.prompt).not.toContain('{"bi_answer"');
    expect(await waitingWebTextVideoIds(context.deps)).toEqual([7]);
    expect(context.dispatch).not.toHaveBeenCalled();
  });

  it("hai extension cùng nhận: chỉ một bên được; lease hết hạn thì giao lại, câu đã gửi còn nguyên", async () => {
    const [first, second] = [await claimNextWebText(context.deps), await claimNextWebText(context.deps)];
    expect([first.job?.videoId, second.job]).toEqual([7, null]);
    await submitWebText({ videoId: 7, turnId: "turn1", answer: envelope({ code: "turn1" }), deps: context.deps });
    context.clock.now = later(WEB_TEXT_LEASE_MS + 1);
    const again = await claimNextWebText(context.deps);
    expect(again.job).toMatchObject({ step: 2 });
    expect(context.records.get(7)?.answers).toHaveLength(1);
  });

  it("AC-6 công tắc tắt: không việc, không chặn, không tạo bản ghi", async () => {
    context.state.enabled = false;
    expect((await claimNextWebText(context.deps)).job).toBeNull();
    expect(await waitingWebTextVideoIds(context.deps)).toEqual([]);
    expect(context.records.size).toBe(0);
  });

  it.each([
    ["AC-9 thể loại khác", { genre: "tiên hiệp" }],
    ["đã lên YouTube", { youtubeVideoId: "abc" }],
    ["video đã dựng từng phần", { meta: { lifeMetadataVersion: 1 } }],
    ["đang viết lại", { meta: { slimRewriting: true } }],
    ["chưa có truyện", { content: " " }],
  ])("%s: không đổi", async (_name, patch) => {
    const other = setup({ candidates: [candidate(patch as Partial<WebTextCandidate>)] });
    expect(await waitingWebTextVideoIds(other.deps)).toEqual([]);
  });

  it("bản held đã xuất xong, xếp hàng dựng lại thì làm lại trên web", async () => {
    const other = setup({ candidates: [candidate({ durationSec: 100, meta: { lifeMetadataVersion: 1, metadataIssues: ["x"] } as never })] });
    expect(await waitingWebTextVideoIds(other.deps)).toEqual([7]);
  });
});

describe("AC-2 nhận câu trả lời", () => {
  it("đủ bước: lưu kết quả và bắn render đúng một lần, gửi trùng không bắn thêm", async () => {
    await claimNextWebText(context.deps);
    const next = await submitWebText({ videoId: 7, turnId: "turn1", answer: envelope({ code: "turn1" }), deps: context.deps });
    expect(next.job).toMatchObject({ turnId: "turn2", step: 2, sameChat: false });
    const last = { videoId: 7, turnId: "turn2", answer: envelope({ code: "turn2" }) };
    expect(await submitWebText({ ...last, deps: context.deps })).toEqual({ done: true });
    expect(await submitWebText({ ...last, deps: context.deps })).toEqual({ done: true });
    await claimNextWebText(context.deps);
    expect(context.dispatch).toHaveBeenCalledTimes(1);
    expect(await waitingWebTextVideoIds(context.deps)).toEqual([]);
    const hash = storyHashOf(context.candidates[0]);
    expect(await preparedWebMeta({ videoId: 7, storyHash: hash, deps: context.deps })).toMatchObject({ title: "T" });
    expect(await preparedWebMeta({ videoId: 7, storyHash: "khac", deps: context.deps })).toBeNull();
  });

  it("gửi trùng lượt giữa: trả lại bước kế, không cộng câu", async () => {
    await claimNextWebText(context.deps);
    const sent = { videoId: 7, turnId: "turn1", answer: envelope({ code: "turn1" }) };
    await submitWebText({ ...sent, deps: context.deps });
    const again = await submitWebText({ ...sent, deps: context.deps });
    expect(again.job).toMatchObject({ turnId: "turn2", step: 2 });
    expect(context.records.get(7)?.answers).toHaveLength(1);
  });

  it("dispatch hỏng thì lượt hỏi sau thử lại", async () => {
    const one = setup({ candidates: [candidate()], steps: 1 });
    one.dispatch.mockResolvedValueOnce(false);
    await claimNextWebText(one.deps);
    await submitWebText({ videoId: 7, turnId: "turn1", answer: envelope({ code: "turn1" }), deps: one.deps });
    await claimNextWebText(one.deps);
    await claimNextWebText(one.deps);
    expect(one.dispatch).toHaveBeenCalledTimes(2);
  });

  it("AC-8 sai mã lượt (ở khung gửi hoặc trong JSON): 409, không ghi", async () => {
    await claimNextWebText(context.deps);
    for (const bad of [{ turnId: "cu", answer: envelope({ code: "cu" }) }, { turnId: "turn1", answer: envelope({ code: "cu" }) }]) {
      await expect(submitWebText({ videoId: 7, ...bad, deps: context.deps })).rejects.toBeInstanceOf(WebTextConflictError);
    }
    expect(context.records.get(7)?.answers).toEqual([]);
  });

  it("AC-8 cụt, sai khuôn, vọng lại prompt: sửa cùng chat, rồi chat mới, rồi lùi dòng lệnh", async () => {
    const { job } = await claimNextWebText(context.deps);
    const first = await submitWebText({ videoId: 7, turnId: "turn1", answer: '{"bi_answer":"turn1","data":{"ok":"', deps: context.deps });
    expect(first.job).toMatchObject({ turnId: "turn2", sameChat: true, step: 1 });
    expect(first.job?.prompt).not.toContain("P0");
    const second = await submitWebText({ videoId: 7, turnId: "turn2", answer: envelope({ code: "turn2", data: { sai: 1 } }), deps: context.deps });
    expect(second.job).toMatchObject({ turnId: "turn3", sameChat: false });
    expect(second.job?.prompt).toContain("P0");
    const third = await submitWebText({ videoId: 7, turnId: "turn3", answer: String(job?.prompt), deps: context.deps });
    expect(third).toEqual({ done: true, fallback: true });
    expect(context.records.get(7)).toMatchObject({ status: WebTextStatus.Fallback, answers: [] });
    expect(context.dispatch).toHaveBeenCalledTimes(1);
  });

  it("AC-4 chạm trần 9 câu thì lùi dòng lệnh", async () => {
    const long = setup({ candidates: [candidate()], steps: 20 });
    let reply = { job: (await claimNextWebText(long.deps)).job } as Awaited<ReturnType<typeof submitWebText>>;
    let sent = 0;
    while (reply.job) {
      reply = await submitWebText({ videoId: 7, turnId: reply.job.turnId, answer: envelope({ code: reply.job.turnId }), deps: long.deps });
      sent += 1;
    }
    expect([sent, reply.fallback]).toEqual([9, true]);
  });

  it("AC-5 truyện đổi giữa chừng: từ chối câu cũ, làm lại theo truyện mới", async () => {
    await claimNextWebText(context.deps);
    await submitWebText({ videoId: 7, turnId: "turn1", answer: envelope({ code: "turn1" }), deps: context.deps });
    context.candidates[0].content = "Truyện đã sửa.";
    await expect(submitWebText({ videoId: 7, turnId: "turn2", answer: envelope({ code: "turn2" }), deps: context.deps })).rejects.toBeInstanceOf(WebTextConflictError);
    expect(context.records.get(7)?.answers).toEqual([]);
    expect((await claimNextWebText(context.deps)).job).toMatchObject({ step: 1 });
  });

  it("lỗi phát lại thoáng qua giữ nguyên câu đã có; lỗi lặp đủ 3 lần mới lùi dòng lệnh", async () => {
    await claimNextWebText(context.deps);
    await submitWebText({ videoId: 7, turnId: "turn1", answer: envelope({ code: "turn1" }), deps: context.deps });
    context.replay.mockRejectedValue(new Error("connection reset"));
    const sent = { videoId: 7, turnId: "turn2", answer: envelope({ code: "turn2" }) };
    await expect(submitWebText({ ...sent, deps: context.deps })).rejects.toThrow("connection reset");
    await expect(submitWebText({ ...sent, deps: context.deps })).rejects.toThrow("connection reset");
    expect(context.records.get(7)).toMatchObject({ status: WebTextStatus.Pending, turnId: "turn2" });
    expect(context.records.get(7)?.answers).toHaveLength(1);
    expect(await submitWebText({ ...sent, deps: context.deps })).toEqual({ done: true, fallback: true });
  });

  it("lỗi nạp nguồn (DB) không bao giờ bỏ câu đã có, /next vẫn trả lời được", async () => {
    context.loadSource.mockRejectedValue(new Error("db down"));
    for (const round of [1, 2, 3, 4]) {
      context.clock.now = later(round * (WEB_TEXT_LEASE_MS + 1));
      expect((await claimNextWebText(context.deps)).job).toBeNull();
    }

    expect(context.records.get(7)?.status).toBe(WebTextStatus.Pending);
  });
});

describe("AC-4, AC-10 lùi dòng lệnh và trạng thái", () => {
  it("chờ quá 6 giờ thì hết chặn render, câu đến muộn bị từ chối", async () => {
    await claimNextWebText(context.deps);
    context.clock.now = later(WEB_TEXT_WAIT_LIMIT_MS + 1);
    expect(await waitingWebTextVideoIds(context.deps)).toEqual([]);
    await expect(submitWebText({ videoId: 7, turnId: "turn1", answer: envelope({ code: "turn1" }), deps: context.deps })).rejects.toBeInstanceOf(WebTextConflictError);
    expect(context.records.get(7)?.status).toBe(WebTextStatus.Fallback);
  });

  it("chủ kênh bấm cho dòng lệnh làm thay", async () => {
    await waitingWebTextVideoIds(context.deps);
    await requestCliFallback({ videoId: 7, deps: context.deps });
    expect(context.records.get(7)?.status).toBe(WebTextStatus.Fallback);
    expect(context.dispatch).toHaveBeenCalledWith(7);
  });

  it("tiến độ cho Studio: bước đang chờ", async () => {
    await claimNextWebText(context.deps);
    expect((await webTextProgress({ videoIds: [7], deps: context.deps })).get(7)).toMatchObject({ step: 1, job: "seo" });
  });

  it("sau dựng: bản đạt giữ lại, bản giữ (held) đánh dấu đã dùng để lần dựng lại làm mới, bản lùi bị xoá", async () => {
    await waitingWebTextVideoIds(context.deps);
    const record = recordOf(context.records);
    context.records.set(7, { ...record, status: WebTextStatus.Ready, result: { metadataIssues: ["x"] } });
    await releaseWebTextAfterRender({ videoId: 7, deps: context.deps });
    expect(context.records.get(7)?.status).toBe(WebTextStatus.Spent);
    expect(await waitingWebTextVideoIds(context.deps)).toEqual([7]);
    context.records.set(7, { ...recordOf(context.records), status: WebTextStatus.Ready, result: { title: "T" } });
    await releaseWebTextAfterRender({ videoId: 7, deps: context.deps });
    expect(context.records.get(7)?.status).toBe(WebTextStatus.Ready);
    context.records.set(7, { ...recordOf(context.records), status: WebTextStatus.Fallback });
    await releaseWebTextAfterRender({ videoId: 7, deps: context.deps });
    expect(context.records.has(7)).toBe(false);
  });
});

describe("vòng review 1", () => {
  const backlog = () => setup({ candidates: Array.from({ length: 15 }, (_, index) => candidate({ videoId: index + 1 })), steps: 1 });

  it("backlog nhiều video: mỗi lượt hỏi đồng bộ một lần, không đọc lại truyện, hết chỗ thì dừng bắn", async () => {
    const many = backlog();
    await waitingWebTextVideoIds(many.deps);
    for (const [videoId, record] of many.records) {
      many.records.set(videoId, { ...record, status: WebTextStatus.Ready, result: { title: "T" } });
    }

    vi.mocked(many.store.listCandidates).mockClear();
    vi.mocked(many.store.listRecords).mockClear();
    vi.mocked(many.store.loadStories).mockClear();
    many.dispatch.mockResolvedValue(false);
    await claimNextWebText(many.deps);
    expect(many.store.listCandidates).toHaveBeenCalledTimes(1);
    expect(many.store.listRecords).toHaveBeenCalledTimes(1);
    expect(many.store.loadStories).not.toHaveBeenCalled();
    expect(many.dispatch).toHaveBeenCalledTimes(1);
  });

  it("chương bị chặn vì thiếu bằng chứng người kể thì không chờ browser", async () => {
    const elderProfile = { age: 68 } as never;
    const blocked = setup({ candidates: [candidate({ elderProfile })] });
    expect(await waitingWebTextVideoIds(blocked.deps)).toEqual([]);
    expect(blocked.records.get(7)?.status).toBe(WebTextStatus.Fallback);
  });

  it("hai extension cùng bắn lại bản đã xong: bên thua không lỗi", async () => {
    const one = setup({ candidates: [candidate()], steps: 1 });
    await waitingWebTextVideoIds(one.deps);
    one.records.set(7, { ...recordOf(one.records), status: WebTextStatus.Ready, result: { title: "T" } });
    one.store.replaceRecord = () => Promise.resolve(false);
    await expect(claimNextWebText(one.deps)).resolves.toEqual({ job: null });
    expect(one.dispatch).not.toHaveBeenCalled();
  });

  it("extension báo lỗi 3 lần thì lùi dòng lệnh sớm; hết lượt ChatGPT không tính", async () => {
    await claimNextWebText(context.deps);
    for (const limit of [true, true, true]) {
      await recordWebTextFailure({ videoId: 7, message: "hết lượt", limit, deps: context.deps });
    }

    expect(context.records.get(7)?.status).toBe(WebTextStatus.Pending);
    for (const message of ["a", "b", "c"]) {
      await recordWebTextFailure({ videoId: 7, message, limit: false, deps: context.deps });
    }

    expect(context.records.get(7)?.status).toBe(WebTextStatus.Fallback);
    expect(context.dispatch).toHaveBeenCalledWith(7);
  });

  it("đổi tên chương: cache tiêu đề của lượt dựng web tách theo truyện, đường dòng lệnh như cũ", () => {
    const [before, after] = [candidate(), candidate({ chapterTitle: "Tên mới" })].map((row) => renderCacheTag({ publicationTag: "-p", storyHash: storyHashOf(row), isWebMeta: true }));
    expect(before).not.toBe(after);
    expect(renderCacheTag({ publicationTag: "-p", storyHash: "h", isWebMeta: false })).toBe("-p");
  });
});

describe("vòng review 2", () => {
  it("chủ kênh chấp nhận cảnh báo mà không sửa chữ: xét lại, không kẹt ở bản lùi", () => {
    const approved = candidate({ meta: { editorialApproval: "v1" } as never });
    expect(storyHashOf(approved)).not.toBe(storyHashOf(candidate()));
  });

  it("bản đã dựng dở hoặc vừa được đẩy không chặn việc bắn lại bản sau", async () => {
    const rows = [
      candidate({ videoId: 1 }), candidate({ videoId: 2 }), candidate({ videoId: 3 }),
    ];
    const many = setup({ candidates: rows, steps: 1 });
    await waitingWebTextVideoIds(many.deps);
    for (const [videoId, record] of many.records) {
      many.records.set(videoId, { ...record, status: WebTextStatus.Ready, result: { title: "T" } });
    }

    rows[0].meta = { lifeMetadataVersion: 1 } as never;
    rows[1].meta = { renderDispatchedAt: NOW.toISOString() } as never;
    await claimNextWebText(many.deps);
    expect(many.dispatch.mock.calls).toEqual([[3]]);
  });
});
