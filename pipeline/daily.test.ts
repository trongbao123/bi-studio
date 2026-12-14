import { afterEach, describe, expect, it, vi } from "vitest";

// Tạm ngưng AI → dispatchRenderJob trả false, renderOrDispatch dựng tại chỗ (không gọi mạng thật).
vi.mock("@/lib/ai/studio-pause", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai/studio-pause")>()), studioAiPaused: vi.fn().mockResolvedValue(true) }));
import { HISTORY_GENRE } from "@/lib/story/history";
import { hasUnresolvedOpeningGate, unnotifiedUnresolvedOpeningGate } from "@/lib/story/service";
import { VoiceGiveUpError } from "./voice-engines-policy";
import { isRenderDead, isRenderStuck, renderFailureNote, renderQueueOrder, renderQueuedVideo, renderRunTerminated, shouldDispatchHistoryAuto, writeOutcomeNote, type RenderQueueRow } from "./daily";
import { LIFE_CLAIM_DEFERRED } from "./render";

const row = (o: Partial<RenderQueueRow>): RenderQueueRow => ({ id: 1, channel: "main", genre: "Tiên hiệp", ...o });

describe("lọc video lịch sử khỏi hàng đợi render chung (historyauto lo trọn)", () => {
  it("video lịch sử không vào hàng đợi chung, dù ngày nào", () => {
    const rows = [row({ id: 1, genre: HISTORY_GENRE, channel: "lich-su" }), row({ id: 2, genre: "Tiên hiệp" })];
    expect(renderQueueOrder(rows, "lich-su").map((r) => r.id)).toEqual([2]);
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2]);
  });

  it("renderRank nhỏ dựng trước; video không có hạng xếp sau, giữ thứ tự id", () => {
    const rows = [row({ id: 1, channel: "chuyen-doi" }), row({ id: 2, channel: "chuyen-doi", rank: 2 }), row({ id: 3, channel: "chuyen-doi", rank: 1 }), row({ id: 4, channel: "chuyen-doi" })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([3, 2, 1, 4]);
  });

  it("kênh phụ (không phải main) render trước kênh gốc", () => {
    const rows = [row({ id: 1, channel: "main" }), row({ id: 2, channel: "chuyen-doi" })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2, 1]);
  });

  it("chuyện đời vẫn dựng cả ngày kênh lịch sử (không để cả ngày không video nào lên)", () => {
    const rows = [row({ id: 1, channel: "chuyen-doi" }), row({ id: 2, channel: "main" })];
    expect(renderQueueOrder(rows, "lich-su").map((r) => r.id)).toEqual([1, 2]);
  });

  it("cùng kênh thì theo thứ tự id tăng dần", () => {
    const rows = [row({ id: 5 }), row({ id: 2 }), row({ id: 3 })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2, 3, 5]);
  });
});

describe("video kẹt 'đang render' quá lâu (job bị huỷ/hết giờ giữa chừng)", () => {
  const now = new Date("2026-11-28T12:00:00Z");

  it("video thường kẹt quá 30 phút → requeue", () => {
    expect(isRenderStuck(false, new Date("2026-11-28T11:29:00Z"), now)).toBe(true);
    expect(isRenderStuck(false, new Date("2026-11-28T11:31:00Z"), now)).toBe(false);
  });

  it("video lịch sử chưa quá 7 giờ dù hơn 30 phút → KHÔNG requeue (dựng tới 4,5 giờ)", () => {
    expect(isRenderStuck(true, new Date("2026-11-28T08:00:00Z"), now)).toBe(false);
  });

  it("video lịch sử quá 7 giờ → requeue", () => {
    expect(isRenderStuck(true, new Date("2026-11-28T04:59:00Z"), now)).toBe(true);
  });
});

describe("daily có nên dispatch job lịch sử kế tiếp không — đếm bằng countHistoryBacklog, không phải status 'ready'", () => {
  it("kho chưa đủ → dispatch", () => {
    expect(shouldDispatchHistoryAuto(0, 2)).toBe(true);
    expect(shouldDispatchHistoryAuto(1, 2)).toBe(true);
  });

  it("kho đã đủ → không dispatch thêm", () => {
    expect(shouldDispatchHistoryAuto(2, 2)).toBe(false);
    expect(shouldDispatchHistoryAuto(3, 2)).toBe(false);
  });
});

it("dispatches existing queued work even when the history buffer is full", () => {
  expect(shouldDispatchHistoryAuto(2, 2, true)).toBe(true);
});

describe("writeOutcomeNote (LIFE-OPENING-GATE AC-1, review round 2 #R2-1) — dòng kế tiếp trong tin Telegram báo chương vừa viết", () => {
  it("blocked → luôn báo GIỮ LẠI chờ duyệt tay, dù series bật autoApprove", () => {
    const note = writeOutcomeNote({ chapter: { id: 42, openingGate: { status: "blocked", reason: null }, warning: "Mở đầu chưa đạt: ..." }, autoApprove: true });
    expect(note).toMatch(/GIỮ LẠI/);
    expect(note).toContain("/chapters/42");
    expect(note).toContain("Mở đầu chưa đạt");
  });

  it("[R2-1] pending (chưa chấm, vd Critic hết quota giữa lượt kết) → luôn báo GIỮ LẠI, KHÔNG báo 'đã tự duyệt' dù series bật autoApprove", () => {
    const note = writeOutcomeNote({ chapter: { id: 9, openingGate: { status: "pending", reason: null }, warning: null }, autoApprove: true });
    expect(note).toMatch(/GIỮ LẠI/);
    expect(note).not.toMatch(/đã tự duyệt/i);
    expect(note).toContain("/chapters/9");
  });

  it("openingGate null + autoApprove → báo đã tự duyệt", () => {
    expect(writeOutcomeNote({ chapter: { id: 1, openingGate: null, warning: null }, autoApprove: true })).toBe("Đã tự duyệt, đang xếp hàng render.");
  });

  it("openingGate null + không autoApprove → mời duyệt tay", () => {
    expect(writeOutcomeNote({ chapter: { id: 7, openingGate: null, warning: null }, autoApprove: false })).toContain("/chapters/7");
  });
});

describe("hasUnresolvedOpeningGate (LIFE-OPENING-GATE review round 1 blocker) — bộ có chương blocked/pending thì dừng viết thêm", () => {
  it("không chương nào draft, hoặc mọi chương đã đạt cổng (null) → false", () => {
    expect(hasUnresolvedOpeningGate([])).toBe(false);
    expect(hasUnresolvedOpeningGate([{ openingGate: null }, { openingGate: null }])).toBe(false);
  });

  it("có chương blocked → true, dù chương khác null", () => {
    expect(hasUnresolvedOpeningGate([{ openingGate: null }, { openingGate: { status: "blocked", reason: "x" } }])).toBe(true);
  });

  it("có chương pending (viết trên Vercel, chưa chấm) → true", () => {
    expect(hasUnresolvedOpeningGate([{ openingGate: { status: "pending", reason: null } }])).toBe(true);
  });
});

describe("unnotifiedUnresolvedOpeningGate (review round 2, minor) — báo Telegram đúng 1 lần khi bộ đứng vì cổng", () => {
  it("chương blocked/pending CHƯA báo (notifiedStuck falsy) → có trong danh sách cần báo", () => {
    const blocked = { id: 1, openingGate: { status: "blocked" as const, reason: "x" } };
    const pending = { id: 2, openingGate: { status: "pending" as const, reason: null } };
    expect(unnotifiedUnresolvedOpeningGate([blocked, pending]).map((c) => c.id)).toEqual([1, 2]);
  });

  it("chương ĐÃ báo (notifiedStuck: true) → không báo lại", () => {
    const already = { id: 1, openingGate: { status: "blocked" as const, reason: "x", notifiedStuck: true } };
    expect(unnotifiedUnresolvedOpeningGate([already])).toEqual([]);
  });

  it("openingGate null (đạt cổng) → không có trong danh sách", () => {
    expect(unnotifiedUnresolvedOpeningGate([{ id: 1, openingGate: null }])).toEqual([]);
  });
});

describe("isRenderDead (VIEW-ENGINE AC-2/AC-3, case 4/5/8) — nhận video chết bằng run GitHub đã kết thúc", () => {
  const now = new Date("2026-12-07T13:00:00Z");

  it("case 4: run GitHub đã kết thúc mà video còn rendering thì chết ngay, không chờ ngưỡng (nhịp tim 1 phút trước)", () => {
    expect(isRenderDead({ history: false, updatedAt: new Date("2026-12-07T12:59:00Z"), now, runTerminated: true })).toBe(true);
  });

  it("case 5: không biết trạng thái run (run_url rỗng/máy nhà) thì giữ ngưỡng im lặng 30 phút", () => {
    expect(isRenderDead({ history: false, updatedAt: new Date("2026-12-07T12:59:00Z"), now, runTerminated: false })).toBe(false);
    expect(isRenderDead({ history: false, updatedAt: new Date("2026-12-07T12:25:00Z"), now, runTerminated: false })).toBe(true);
  });

  it("case 8: video lịch sử im lặng 6 giờ, không rõ run thì giữ rendering (ngưỡng 7 giờ)", () => {
    expect(isRenderDead({ history: true, updatedAt: new Date("2026-12-07T07:00:00Z"), now, runTerminated: false })).toBe(false);
    expect(isRenderDead({ history: true, updatedAt: new Date("2026-12-07T08:00:00Z"), now, runTerminated: false })).toBe(false);
  });

  it("case 8: video lịch sử im lặng quá 7 giờ vẫn requeue dù không rõ run", () => {
    expect(isRenderDead({ history: true, updatedAt: new Date("2026-12-07T05:59:00Z"), now, runTerminated: false })).toBe(true);
  });
});

describe("renderRunTerminated (VIEW-ENGINE AC-2/AC-3, case 4/5/6/7) — tra run qua confirmedTerminalManualRun, không tự dựng URL", () => {
  const runUrl = "https://github.com/example/studio/actions/runs/123";

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function stubGithub(fetchRun: ReturnType<typeof vi.fn>) {
    vi.stubEnv("GITHUB_REPOSITORY", "example/studio");
    vi.stubEnv("GH_REPO", "example/studio");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    vi.stubGlobal("fetch", fetchRun);
  }

  it("case 4: run đã completed đúng repo cấu hình → true", async () => {
    const fetchRun = vi.fn().mockResolvedValue(Response.json({ id: 123, status: "completed" }));
    stubGithub(fetchRun);
    expect(await renderRunTerminated(runUrl)).toBe(true);
  });

  it("run còn in_progress → false (video đang dựng thật, không requeue)", async () => {
    stubGithub(vi.fn().mockResolvedValue(Response.json({ id: 123, status: "in_progress" })));
    expect(await renderRunTerminated(runUrl)).toBe(false);
  });

  it("case 5: run_url rỗng/null (dựng ở máy nhà) → false và không gọi GitHub", async () => {
    const fetchRun = vi.fn();
    stubGithub(fetchRun);
    expect(await renderRunTerminated(null)).toBe(false);
    expect(await renderRunTerminated("")).toBe(false);
    expect(fetchRun).not.toHaveBeenCalled();
  });

  it("case 6: run_url trỏ repo KHÁC → false và không gửi GH_TOKEN tới đó", async () => {
    const fetchRun = vi.fn();
    stubGithub(fetchRun);
    expect(await renderRunTerminated(runUrl.replace("example/studio", "other/studio"))).toBe(false);
    expect(fetchRun).not.toHaveBeenCalled();
  });

  it("case 7: GitHub API timeout/lỗi mạng → false (rơi về ngưỡng im lặng, không requeue bừa)", async () => {
    stubGithub(vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")));
    expect(await renderRunTerminated(runUrl)).toBe(false);
  });

  it("thiếu GH_TOKEN → false và không gọi GitHub", async () => {
    const fetchRun = vi.fn();
    stubGithub(fetchRun);
    vi.stubEnv("GH_TOKEN", "");
    expect(await renderRunTerminated(runUrl)).toBe(false);
    expect(fetchRun).not.toHaveBeenCalled();
  });
});

describe("renderQueueOrder với doneSteps (VIEW-ENGINE AC-4, case 9) — video dở nhiều nhất dựng trước video mới", () => {
  const lifeRow = (o: Partial<RenderQueueRow>): RenderQueueRow => row({ channel: "chuyen-doi", genre: "life", ...o });

  it("case 9: thứ tự rank → dở → mới (id nhỏ là video mới, id lớn là video dở)", () => {
    const rows = [lifeRow({ id: 30, doneSteps: 0 }), lifeRow({ id: 31, doneSteps: 2 }), lifeRow({ id: 32, doneSteps: 0, rank: 1 })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([32, 31, 30]);
  });

  it("nhiều doneSteps hơn đứng trước; bằng nhau thì id nhỏ trước", () => {
    const rows = [lifeRow({ id: 5, doneSteps: 1 }), lifeRow({ id: 6, doneSteps: 3 }), lifeRow({ id: 4, doneSteps: 1 })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([6, 4, 5]);
  });

  it("doneSteps null/thiếu coi như 0", () => {
    const rows = [lifeRow({ id: 1, doneSteps: null }), lifeRow({ id: 2 }), lifeRow({ id: 3, doneSteps: 1 })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([3, 1, 2]);
  });

  it("kênh main vẫn đứng sau cùng, dù dở nhiều bước hơn", () => {
    const rows = [row({ id: 1, channel: "main", doneSteps: 5 }), lifeRow({ id: 2, doneSteps: 0 })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2, 1]);
  });
});

describe("renderQueuedVideo (VIEW-ENGINE-2 AC-6) — lượt hoãn claim vì ngân sách không tính là đã render", () => {
  it("renderVideo trả LIFE_CLAIM_DEFERRED (hoãn claim) → 'deferred', renderQueue không cộng run.rendered", async () => {
    const renderLocally = vi.fn().mockResolvedValue(LIFE_CLAIM_DEFERRED);
    expect(await renderQueuedVideo(77, renderLocally)).toBe("deferred");
    expect(renderLocally).toHaveBeenCalledWith(77);
  });

  it("renderVideo dựng xong (không trả gì) → 'rendered' như cũ", async () => {
    expect(await renderQueuedVideo(77, vi.fn().mockResolvedValue(undefined))).toBe("rendered");
  });

  it("lỗi của renderVideo vẫn ném nguyên vẹn lên renderQueue", async () => {
    await expect(renderQueuedVideo(77, vi.fn().mockRejectedValue(new Error("hết quota")))).rejects.toThrow("hết quota");
  });
});

describe("renderFailureNote (không báo Telegram lần hai cho lỗi giọng đã báo)", () => {
  it("VoiceGiveUpError đã được render.ts báo 🔇 => không thêm dòng lỗi cho daily", () => {
    expect(renderFailureNote(7, new VoiceGiveUpError("thiếu giọng đọc 3 lượt"))).toBeNull();
  });

  it("lỗi khác vẫn thành dòng lỗi có số video", () => {
    expect(renderFailureNote(7, new Error("ffmpeg chết"))).toBe("video #7: ffmpeg chết");
    expect(renderFailureNote(8, "chuỗi")).toBe("video #8: chuỗi");
  });
});
