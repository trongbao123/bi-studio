import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { studioAiPaused } = vi.hoisted(() => ({ studioAiPaused: vi.fn() }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: (...args: unknown[]) => studioAiPaused(...args) }));

import { dispatchRenderJob, MAX_RENDER_JOBS, renderDispatchPlan, renderOrDispatch } from "./render-dispatch";

describe("renderDispatchPlan (VIEW-ENGINE AC-5, case 10)", () => {
  it("MAX_RENDER_JOBS là 3", () => {
    expect(MAX_RENDER_JOBS).toBe(3);
  });

  it("case 10: hàng đợi 4 video thì chỉ đẩy 3 đầu, video thứ 4 giữ queued cho lượt sau", () => {
    const queue = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
    expect(renderDispatchPlan(queue)).toEqual([1, 2, 3]);
  });

  it("hàng đợi trống thì không đẩy gì", () => {
    expect(renderDispatchPlan([])).toEqual([]);
  });

  it("hàng đợi ít hơn trần thì đẩy hết, giữ nguyên thứ tự", () => {
    expect(renderDispatchPlan([{ id: 9 }, { id: 4 }])).toEqual([9, 4]);
  });

  it("maxJobs tuỳ chọn ghi đè trần mặc định", () => {
    expect(renderDispatchPlan([{ id: 1 }, { id: 2 }, { id: 3 }], 1)).toEqual([1]);
  });
});

describe("dispatchRenderJob (VIEW-ENGINE AC-5, case 11/12)", () => {
  beforeEach(() => {
    studioAiPaused.mockReset().mockResolvedValue(false);
    vi.stubEnv("GH_TOKEN", "fixture-token");
    vi.stubEnv("GITHUB_REPOSITORY", "example/studio");
    vi.stubEnv("GH_REPO", "example/studio");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("dispatch thành công → true, gọi render.yml của đúng repo với video_id dạng chuỗi", async () => {
    const fetchDispatch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchDispatch);
    expect(await dispatchRenderJob(42)).toBe(true);
    const [url, init] = fetchDispatch.mock.calls[0];
    expect(url).toBe("https://api.github.com/repos/example/studio/actions/workflows/render.yml/dispatches");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer fixture-token");
    expect(JSON.parse(init.body).inputs.video_id).toBe("42");
  });

  it("case 11: GitHub trả 403 (thiếu actions:write) → false, không ném", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 })));
    await expect(dispatchRenderJob(42)).resolves.toBe(false);
  });

  it("lỗi mạng khi dispatch → false, không ném", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNRESET")));
    await expect(dispatchRenderJob(42)).resolves.toBe(false);
  });

  it("thiếu GH_TOKEN → false và không gọi GitHub", async () => {
    const fetchDispatch = vi.fn();
    vi.stubGlobal("fetch", fetchDispatch);
    vi.stubEnv("GH_TOKEN", "");
    expect(await dispatchRenderJob(42)).toBe(false);
    expect(fetchDispatch).not.toHaveBeenCalled();
  });

  it("case 12: Studio đang tạm ngưng AI → false và không gọi GitHub", async () => {
    studioAiPaused.mockResolvedValue(true);
    const fetchDispatch = vi.fn();
    vi.stubGlobal("fetch", fetchDispatch);
    expect(await dispatchRenderJob(42)).toBe(false);
    expect(fetchDispatch).not.toHaveBeenCalled();
  });
});

describe("renderOrDispatch (VIEW-ENGINE AC-5, case 11) — dispatch thất bại thì dựng tại chỗ đúng video đó", () => {
  beforeEach(() => {
    studioAiPaused.mockReset().mockResolvedValue(false);
    vi.stubEnv("GH_TOKEN", "fixture-token");
    vi.stubEnv("GITHUB_REPOSITORY", "example/studio");
    vi.stubEnv("GH_REPO", "example/studio");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("case 11: dispatch 403 → gọi renderLocally(đúng video id), trả 'rendered'", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 })));
    const renderLocally = vi.fn().mockResolvedValue(undefined);
    expect(await renderOrDispatch(77, renderLocally)).toBe("rendered");
    expect(renderLocally).toHaveBeenCalledTimes(1);
    expect(renderLocally).toHaveBeenCalledWith(77);
  });

  it("dispatch thành công → KHÔNG dựng tại chỗ, trả 'dispatched'", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const renderLocally = vi.fn();
    expect(await renderOrDispatch(77, renderLocally)).toBe("dispatched");
    expect(renderLocally).not.toHaveBeenCalled();
  });

  it("tạm ngưng AI (dispatch false) → cũng rơi về dựng tại chỗ", async () => {
    studioAiPaused.mockResolvedValue(true);
    vi.stubGlobal("fetch", vi.fn());
    const renderLocally = vi.fn().mockResolvedValue(undefined);
    expect(await renderOrDispatch(5, renderLocally)).toBe("rendered");
    expect(renderLocally).toHaveBeenCalledWith(5);
  });

  it("lỗi khi dựng tại chỗ (vd hết quota) được ném lại cho renderQueue xử lý", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 })));
    const renderLocally = vi.fn().mockRejectedValue(new Error("hết quota"));
    await expect(renderOrDispatch(77, renderLocally)).rejects.toThrow("hết quota");
  });
});

describe("renderJobsToStart (VIEW-ENGINE AC-5, case 23) — trần 3 job tính trên TỔNG job đang bay, không theo từng lần gọi renderQueue", () => {
  const queue = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

  it("case 23: 2 job đang bay thì lượt này chỉ đẩy thêm 1", async () => {
    const { renderJobsToStart } = await import("./render-dispatch");
    expect(renderJobsToStart({ queue, inFlight: 2 })).toEqual([1]);
  });

  it("case 23: đã đủ 3 job đang bay (hoặc hơn) thì không đẩy gì", async () => {
    const { renderJobsToStart } = await import("./render-dispatch");
    expect(renderJobsToStart({ queue, inFlight: 3 })).toEqual([]);
    expect(renderJobsToStart({ queue, inFlight: 5 })).toEqual([]);
  });

  it("không có job nào đang bay thì đẩy tối đa 3", async () => {
    const { renderJobsToStart } = await import("./render-dispatch");
    expect(renderJobsToStart({ queue, inFlight: 0 })).toEqual([1, 2, 3]);
  });

  it("rollback RENDER_MAX_JOBS=0: tắt dispatch, mọi video trong hàng đợi dựng tại chỗ như trước", async () => {
    const { renderJobsToStart } = await import("./render-dispatch");
    expect(renderJobsToStart({ queue, inFlight: 0, maxJobs: 0 })).toEqual([1, 2, 3, 4]);
  });
});

describe("renderJobsToStart — mỗi kênh chỉ dựng 1 video cùng lúc, tuần tự", () => {
  const queue = [
    { id: 1, channel: "chuyen-doi" },
    { id: 2, channel: "chuyen-doi" },
    { id: 3, channel: "main" },
    { id: 4, channel: "main" },
  ];

  it("mỗi kênh chỉ lấy video đầu hàng của kênh đó", async () => {
    const { renderJobsToStart } = await import("./render-dispatch");
    expect(renderJobsToStart({ queue, inFlight: 0 })).toEqual([1, 3]);
  });

  it("kênh đang có video dựng thì không đẩy thêm video nào của kênh đó", async () => {
    const { renderJobsToStart } = await import("./render-dispatch");
    expect(renderJobsToStart({ queue, inFlight: 1, busyChannels: new Set(["chuyen-doi"]) })).toEqual([3]);
    expect(renderJobsToStart({ queue, inFlight: 2, busyChannels: new Set(["chuyen-doi", "main"]) })).toEqual([]);
  });

  it("rollback RENDER_MAX_JOBS=0 vẫn dựng tại chỗ từng video theo thứ tự (job daily tuần tự sẵn)", async () => {
    const { renderJobsToStart } = await import("./render-dispatch");
    expect(renderJobsToStart({ queue, inFlight: 0, maxJobs: 0 })).toEqual([1, 2, 3, 4]);
  });
});

describe("RENDER_MAX_JOBS (rollback trong brief §7)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([["abc"], [""], ["-2"], ["1.5"]])("giá trị rác %j → mặc định 3", async (raw) => {
    vi.stubEnv("RENDER_MAX_JOBS", raw);
    vi.resetModules();
    const dispatch = await import("./render-dispatch");
    expect(dispatch.MAX_RENDER_JOBS).toBe(3);
  });

  it("'5' → 5; '0' → 0 (tắt dispatch)", async () => {
    vi.stubEnv("RENDER_MAX_JOBS", "5");
    vi.resetModules();
    expect((await import("./render-dispatch")).MAX_RENDER_JOBS).toBe(5);
    vi.stubEnv("RENDER_MAX_JOBS", "0");
    vi.resetModules();
    expect((await import("./render-dispatch")).MAX_RENDER_JOBS).toBe(0);
  });

  it("RENDER_MAX_JOBS=0: dispatchRenderJob trả false và không gọi GitHub", async () => {
    vi.stubEnv("RENDER_MAX_JOBS", "0");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    vi.stubEnv("GITHUB_REPOSITORY", "example/studio");
    studioAiPaused.mockResolvedValue(false);
    const fetchDispatch = vi.fn();
    vi.stubGlobal("fetch", fetchDispatch);
    vi.resetModules();
    const dispatch = await import("./render-dispatch");
    expect(await dispatch.dispatchRenderJob(1)).toBe(false);
    expect(fetchDispatch).not.toHaveBeenCalled();
  });

  it("fetch dispatch có AbortSignal.timeout để GitHub treo không làm treo daily", async () => {
    vi.stubEnv("GH_TOKEN", "fixture-token");
    vi.stubEnv("GITHUB_REPOSITORY", "example/studio");
    studioAiPaused.mockResolvedValue(false);
    const fetchDispatch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchDispatch);
    await dispatchRenderJob(9);
    expect(fetchDispatch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
});
