import { afterEach, describe, expect, it, vi } from "vitest";
import type { ArtImage } from "./scene-art";
import { notify } from "@/lib/notify";
import { hasUnresolvedOpeningGate } from "@/lib/story/service";
import { dispatchHistoryAuto } from "./history-dispatch";
import { HistoryScenesPendingError } from "./history-scene-store";
import {
  AWAITING_APPROVAL_REMINDER_THRESHOLD, awaitingApprovalReminder, countAwaitingApproval, countHistoryBacklog, hasRequiredCredits, HISTORY_BUFFER,
  pickHistoryVideoToFinish, pickHistoryVideoToRebuild, pickReadyScript, recoverOverflowCredits, resumeOrStopAfterBudget, type HistoryQueueRow,
} from "./history-script";
import { parseChapterRef } from "./history-chapter-ref";

vi.mock("@/lib/notify", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify")>()),
  notify: vi.fn(async () => undefined),
}));
vi.mock("./history-dispatch", () => ({ dispatchHistoryAuto: vi.fn(async () => true) }));

const art = (o: Partial<ArtImage> = {}): ArtImage => ({ file: "a.jpg", title: "File:A.jpg", url: "u", license: "Public domain", artist: "X", synthetic: false, ...o });

const row = (o: Partial<HistoryQueueRow>): HistoryQueueRow => ({ id: 1, status: "queued", youtubeVideoId: null, publishAt: null, meta: null, uploadStatus: "none", ...o });

describe("chọn video lịch sử để dựng lại (historyAuto) — CHỈ queued", () => {
  it("có video queued chưa lên YouTube → dựng lại video cũ nhất", () => {
    expect(pickHistoryVideoToRebuild([row({ id: 3 }), row({ id: 1 }), row({ id: 2 })])).toBe(1);
  });

  it("video failed (TRƯỢT QC, không phải lỗi hạ tầng) → KHÔNG dựng lại tự động — chờ sửa tay rồi Soát lại", () => {
    expect(pickHistoryVideoToRebuild([row({ id: 1, status: "failed" })])).toBeUndefined();
  });

  it("video đã lên YouTube rồi thì bỏ qua dù status còn queued (dữ liệu cũ)", () => {
    expect(pickHistoryVideoToRebuild([row({ id: 1, status: "queued", youtubeVideoId: "abc" })])).toBeUndefined();
  });

  it("video đang rendering hoặc đã ready/published → không phải việc cần dựng lại", () => {
    expect(pickHistoryVideoToRebuild([row({ status: "rendering" })])).toBeUndefined();
    expect(pickHistoryVideoToRebuild([row({ status: "ready" })])).toBeUndefined();
    expect(pickHistoryVideoToRebuild([row({ status: "published" })])).toBeUndefined();
  });

  it("không có video nào → undefined", () => {
    expect(pickHistoryVideoToRebuild([])).toBeUndefined();
  });
});

describe("chọn video lịch sử để hoàn tất (meta/thumbnail/đăng) — ưu tiên cao nhất", () => {
  it("video ready chưa có youtubeVideoId → hoàn tất, cũ nhất trước", () => {
    expect(pickHistoryVideoToFinish([row({ id: 5, status: "ready" }), row({ id: 2, status: "ready" })])).toBe(2);
  });

  it("video ready nhưng đã có youtubeVideoId (lỗi đồng bộ) → không chọn lại", () => {
    expect(pickHistoryVideoToFinish([row({ status: "ready", youtubeVideoId: "x" })])).toBeUndefined();
  });

  it("video ready nhưng uploadStatus 'failed' (lượt trước đăng lỗi/thiếu ghi công) → không chọn lại, chờ chủ kênh", () => {
    expect(pickHistoryVideoToFinish([row({ status: "ready", uploadStatus: "failed" })])).toBeUndefined();
  });

  it("video ready nhưng uploadStatus 'scheduled' (đã đăng xong, chưa kịp đồng bộ youtubeVideoId) → không chọn lại", () => {
    expect(pickHistoryVideoToFinish([row({ status: "ready", uploadStatus: "scheduled" })])).toBeUndefined();
  });

  it("không hoàn tất lại video đang upload", () => {
    expect(pickHistoryVideoToFinish([row({ status: "ready", uploadStatus: "uploading" })])).toBeUndefined();
  });

  it("ưu tiên tiếp tục bước hoàn tất đã lưu trước cả video ready cũ", () => {
    const interrupted = row({ id: 8, status: "rendering", meta: { historyFinishPending: true } as never });
    expect(pickHistoryVideoToFinish([row({ id: 2, status: "ready" }), interrupted])).toBe(8);
  });

  it("không có video ready nào → undefined", () => {
    expect(pickHistoryVideoToFinish([row({ status: "queued" }), row({ status: "rendering" })])).toBeUndefined();
  });
});

describe("đếm kho video lịch sử (mọi trạng thái chưa phát xong, KHÔNG riêng 'ready')", () => {
  const now = new Date("2026-11-28T12:00:00Z");

  it("queued/rendering/ready đều tính vào kho — không chỉ 'ready'", () => {
    expect(countHistoryBacklog([row({ status: "queued" }), row({ status: "rendering" }), row({ status: "ready" })], now)).toBe(3);
  });

  it("video failed (trượt QC) không tính vào kho — chờ sửa tay", () => {
    expect(countHistoryBacklog([row({ status: "failed" })], now)).toBe(0);
  });

  it("video held (QC giữ lại, §8.4 Task 12) tính NHƯ failed — không tính vào kho (chết, chờ chủ kênh xem tay)", () => {
    expect(countHistoryBacklog([row({ status: "held" })], now)).toBe(0);
  });

  it("video awaiting_approval (chờ duyệt) VẪN tính vào kho — đã dựng xong thật, chỉ chưa đăng", () => {
    expect(countHistoryBacklog([row({ status: "awaiting_approval" })], now)).toBe(1);
  });

  it("video đã publishAt qua rồi (đã phát xong) không tính vào kho", () => {
    expect(countHistoryBacklog([row({ status: "published", publishAt: new Date("2026-11-20T00:00:00Z") })], now)).toBe(0);
  });

  it("video có publishAt trong tương lai (đã lên lịch, chưa phát) vẫn tính vào kho", () => {
    expect(countHistoryBacklog([row({ status: "published", publishAt: new Date("2026-12-01T00:00:00Z") })], now)).toBe(1);
  });

  it("bản gộp (meta.compilation) không tính vào kho lịch sử", () => {
    expect(countHistoryBacklog([row({ status: "ready", meta: { compilation: { seriesId: 1, from: 1, to: 2, videoIds: [1, 2] } } as never })], now)).toBe(0);
  });

  it("HISTORY_BUFFER là ngưỡng dương nhỏ (không tích kho lớn — mỗi lượt dựng tới 4,5 giờ)", () => {
    expect(HISTORY_BUFFER).toBeGreaterThan(0);
    expect(HISTORY_BUFFER).toBeLessThanOrEqual(3);
  });
});

describe("nhắc Telegram khi dồn video chờ duyệt (§8.4 Task 12 review round 1 #3)", () => {
  it("countAwaitingApproval: chỉ đếm status awaiting_approval, bỏ qua trạng thái khác", () => {
    expect(countAwaitingApproval([row({ status: "awaiting_approval" }), row({ status: "held" }), row({ status: "awaiting_approval" }), row({ status: "ready" })])).toBe(2);
  });

  it("nhắc khi hàng chờ duyệt đủ kho và daily ngừng dựng thêm", () => {
    expect(awaitingApprovalReminder("Bộ X", HISTORY_BUFFER)).toContain(String(HISTORY_BUFFER));
  });

  it("dưới ngưỡng → null (không nhắc)", () => {
    expect(awaitingApprovalReminder("Bộ X", AWAITING_APPROVAL_REMINDER_THRESHOLD - 1)).toBeNull();
  });

  it("đúng/vượt ngưỡng → câu nhắc có tên bộ + số lượng", () => {
    const msg = awaitingApprovalReminder("Bộ X", AWAITING_APPROVAL_REMINDER_THRESHOLD);
    expect(msg).toContain("Bộ X");
    expect(msg).toContain(String(AWAITING_APPROVAL_REMINDER_THRESHOLD));
  });
});

describe("đủ ghi công để đăng không — kiểm thẳng bản ghi historyCredits (images+music), không chỉ suy từ nhạc", () => {
  it("null (không tìm được bản ghi — resume thiếu dữ liệu, hoặc video dựng tay từ trước khi có trường này) → KHÔNG đủ, không được đăng", () => {
    expect(hasRequiredCredits(null)).toBe(false);
  });

  it("có nhạc đã dùng → đủ ghi công", () => {
    expect(hasRequiredCredits({ images: [], musicFiles: ["pipeline/music/Rites.mp3"] })).toBe(true);
  });

  it("có ảnh thật dù không có nhạc (bản ghi vẫn có thật — kiểm thẳng cả 2 trường, không chỉ nhạc) → đủ ghi công", () => {
    expect(hasRequiredCredits({ images: [art()], musicFiles: [] })).toBe(true);
  });

  it("bản ghi có thật nhưng cả ảnh và nhạc đều rỗng (video toàn cảnh bản đồ/thẻ chữ) → KHÔNG đủ (không phân biệt được với mất dữ liệu)", () => {
    expect(hasRequiredCredits({ images: [], musicFiles: [] })).toBe(false);
  });
});

describe("khôi phục ảnh ghi công chưa nằm trong mô tả (meta cũ chưa có trường overflowCredits)", () => {
  it("ảnh có tên file đã xuất hiện trong mô tả → không tính là ảnh dư", () => {
    const images = [art({ title: "File:Trong.jpg" })];
    expect(recoverOverflowCredits("Mô tả có nhắc File:Trong.jpg ở đây.", images)).toEqual([]);
  });

  it("ảnh chưa xuất hiện trong mô tả → tính là ảnh dư, đủ tên/tác giả/giấy phép/đường dẫn", () => {
    const images = [art({ title: "File:Ngoai.jpg" })];
    const got = recoverOverflowCredits("Mô tả không nhắc ảnh nào.", images);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(/File:Ngoai\.jpg/);
    expect(got[0]).toMatch(/Public domain/);
  });

  it("ảnh AI (synthetic) không bao giờ tính là ảnh dư — không có gì để ghi công", () => {
    const images = [art({ title: "File:AiVe.jpg", synthetic: true })];
    expect(recoverOverflowCredits("Mô tả không nhắc gì.", images)).toEqual([]);
  });

  it("ảnh trùng (storyboard dùng lại) chỉ tính dư một lần", () => {
    const images = [art({ title: "File:Trung.jpg" }), art({ title: "File:Trung.jpg" })];
    expect(recoverOverflowCredits("Không nhắc.", images)).toHaveLength(1);
  });
});

describe("pickReadyScript — kịch bản đã soát đạt chưa có video thì xếp hàng trước khi viết mới", () => {
  const ch = (o: Partial<{ id: number; status: string; content: string; factIssues: unknown; openingGate: { status: "pending" | "blocked"; reason: string | null } | null }>) => ({
    id: 1, status: "draft", content: "kịch bản", factIssues: null, openingGate: null, ...o,
  });

  it("draft, hết lỗi sự thật, có nội dung, chưa có video → chọn", () => {
    expect(pickReadyScript([ch({})], new Set())?.id).toBe(1);
  });

  it("còn lỗi sự thật / chưa viết / đã có video / đã duyệt → không chọn", () => {
    expect(pickReadyScript([ch({ factIssues: [{ quote: "x" }] })], new Set())).toBeUndefined();
    expect(pickReadyScript([ch({ status: "outline", content: "" })], new Set())).toBeUndefined();
    expect(pickReadyScript([ch({})], new Set([1]))).toBeUndefined();
    expect(pickReadyScript([ch({ status: "approved" })], new Set())).toBeUndefined();
  });

  it("[LIFE-OPENING-GATE AC-5, review round 1 #1] openingGate blocked/pending → không chọn (không lách cổng mở đầu/kịch bản)", () => {
    expect(pickReadyScript([ch({ openingGate: { status: "blocked", reason: "mở đầu trượt" } })], new Set())).toBeUndefined();
    expect(pickReadyScript([ch({ openingGate: { status: "pending", reason: null } })], new Set())).toBeUndefined();
  });
});

describe("[review round 2 #R2-1] startNextHistoryVideo/writeHistoryScript — guard dùng hasUnresolvedOpeningGate([written]), KHÔNG chỉ written.blocked", () => {
  it("Critic hết quota giữa lượt kết → writeChapterStep trả openingGate 'pending' (KHÔNG blocked) — hasUnresolvedOpeningGate vẫn phải chặn", () => {
    const written = { chapterId: 1, words: 1000, blocked: false, openingGate: { status: "pending" as const, reason: null } };
    // Trước fix, `startNextHistoryVideo` chỉ so `written.blocked` (false ở đây) → tự duyệt + xếp hàng dựng một
    // kịch bản lịch sử CHƯA qua cổng Critic. Guard đúng phải dùng hasUnresolvedOpeningGate (xét cả "pending").
    expect(hasUnresolvedOpeningGate([written])).toBe(true);
  });

  it("đạt cổng (openingGate null) → không chặn", () => {
    const written = { chapterId: 1, words: 1000, blocked: false, openingGate: null };
    expect(hasUnresolvedOpeningGate([written])).toBe(false);
  });
});

describe("parseChapterRef — factcheck: nhận id chương hoặc <bộ>/<số đề tài>", () => {
  it("id chương", () => expect(parseChapterRef("123")).toEqual({ chapterId: 123 }));
  it("bộ/số", () => expect(parseChapterRef("2/1")).toEqual({ seriesId: 2, number: 1 }));
  it("sai dạng → null", () => expect(parseChapterRef("abc")).toBeNull());
});

describe("resumeOrStopAfterBudget (I1 review round 2 — chốt tiến bộ trước khi đẩy lượt kế, notify đúng kết quả thật)", () => {
  afterEach(() => {
    vi.mocked(notify).mockClear();
    vi.mocked(dispatchHistoryAuto).mockReset().mockResolvedValue(true);
  });

  it("builtThisPass = 0 → KHÔNG dispatch, notify đúng 'lượt này không dựng thêm được cảnh nào'", async () => {
    await resumeOrStopAfterBudget(1, "Sử Ký Kể Chuyện", new HistoryScenesPendingError(10, 20, 0));
    expect(dispatchHistoryAuto).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("không dựng thêm được cảnh nào"));
  });

  it("builtThisPass ≥ 1 + dispatch thành công → dispatch đúng seriesId, notify 'đã đẩy lượt kế tiếp ngay'", async () => {
    vi.mocked(dispatchHistoryAuto).mockResolvedValue(true);
    await resumeOrStopAfterBudget(7, "Sử Ký Kể Chuyện", new HistoryScenesPendingError(10, 20, 5));
    expect(dispatchHistoryAuto).toHaveBeenCalledWith(7);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("đã đẩy lượt kế tiếp ngay"));
  });

  it("builtThisPass ≥ 1 + dispatch THẤT BẠI → notify đúng 'chưa đẩy được', KHÔNG báo sai đã đẩy (I1-log)", async () => {
    vi.mocked(dispatchHistoryAuto).mockResolvedValue(false);
    await resumeOrStopAfterBudget(7, "Sử Ký Kể Chuyện", new HistoryScenesPendingError(10, 20, 5));
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("chưa đẩy được lượt kế"));
    expect(notify).not.toHaveBeenCalledWith(expect.stringContaining("đã đẩy"));
  });

  it("dispatchHistoryAuto ném lỗi bất ngờ → coi như chưa đẩy được, không ném tiếp lên trên", async () => {
    vi.mocked(dispatchHistoryAuto).mockRejectedValue(new Error("network lỗi"));
    await expect(resumeOrStopAfterBudget(7, "Sử Ký Kể Chuyện", new HistoryScenesPendingError(10, 20, 5))).resolves.toBeUndefined();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("chưa đẩy được lượt kế"));
  });
});
