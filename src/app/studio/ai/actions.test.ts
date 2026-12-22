import { afterEach, describe, expect, it, vi } from "vitest";
import { saveJobRoutesAction } from "./actions";

const mocks = vi.hoisted(() => ({
  authorized: vi.fn(async () => true),
  values: vi.fn(),
  onConflict: vi.fn(),
  returning: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorized }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/db", () => ({
  db: () => ({
    insert: () => ({
      values: (value: unknown) => {
        mocks.values(value);
        return {
          onConflictDoUpdate: (config: unknown) => {
            mocks.onConflict(config);
            return { returning: mocks.returning };
          },
        };
      },
    }),
  }),
}));

afterEach(() => vi.resetAllMocks());

const CODEX = { provider: "codex-cli", model: "" };
const GEMINI = { provider: "gemini-cli", model: "gemini-helium-medium" };

describe("saveJobRoutesAction", () => {
  it("chưa đăng nhập → lỗi, không chạm DB", async () => {
    mocks.authorized.mockResolvedValue(false);
    const result = await saveJobRoutesAction({ job: "seo", routes: [GEMINI, CODEX] });
    expect(result.error).toContain("đăng nhập");
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("kiểm đăng nhập trước mọi việc khác, kể cả khi job lạ", async () => {
    mocks.authorized.mockResolvedValue(false);
    const result = await saveJobRoutesAction({ job: "khong-co", routes: [] });
    expect(result.error).toContain("đăng nhập");
  });

  it("job lạ → lỗi, không ghi", async () => {
    const result = await saveJobRoutesAction({ job: "story", routes: [CODEX] });
    expect(result.error).toContain("story");
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("việc local (voice) không có chuỗi AI → lỗi, không ghi", async () => {
    const result = await saveJobRoutesAction({ job: "voice", routes: [CODEX] });
    expect(result.error).toContain("voice");
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it.each([
    ["Opus ở việc không allowOpus", "seo", [{ provider: "claude-cli", model: "opus" }]],
    ["tuyến API trả phí", "seo", [{ provider: "anthropic", model: "claude-opus-5-5" }]],
    ["provider ngoài allowedProviders của colorist", "colorist", [CODEX]],
    ["route sai hình dạng", "seo", [CODEX, { provider: "nope", model: "" }]],
    ["không phải mảng", "seo", "codex"],
  ])("%s → lỗi, không ghi", async (_label, job, routes) => {
    const result = await saveJobRoutesAction({ job, routes });
    expect(result.error).toBeTruthy();
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("chuỗi hợp lệ khác mặc định → ghi đúng một job, vá JSON ở SQL", async () => {
    mocks.returning.mockResolvedValue([{ value: { seo: [GEMINI, CODEX] } }]);
    const result = await saveJobRoutesAction({ job: "seo", routes: [GEMINI, CODEX] });
    expect(result.error).toBeUndefined();
    expect(mocks.values).toHaveBeenCalledWith({ key: "ai_job_routes", value: { seo: [GEMINI, CODEX] } });
    expect(mocks.onConflict.mock.calls[0][0].set.value).toBeDefined();
    expect(mocks.revalidate).toHaveBeenCalledWith("/studio/ai");
  });

  it("route Gemini API được chuyển sang gemini-cli trước khi lưu", async () => {
    mocks.returning.mockResolvedValue([{ value: {} }]);
    await saveJobRoutesAction({ job: "seo", routes: [{ provider: "gemini", model: "" }, CODEX] });
    expect(mocks.values).toHaveBeenCalledWith({ key: "ai_job_routes", value: { seo: [{ provider: "gemini-cli", model: "" }, CODEX] } });
  });

  it.each([
    ["đúng chuỗi mặc định", [CODEX, GEMINI]],
    ["chuỗi rỗng", []],
  ])("%s → xoá ghi đè của job, không giữ bản trùng mặc định", async (_label, routes) => {
    mocks.returning.mockResolvedValue([{ value: {} }]);
    const result = await saveJobRoutesAction({ job: "seo", routes });
    expect(result.error).toBeUndefined();
    expect(mocks.values).toHaveBeenCalledWith({ key: "ai_job_routes", value: {} });
  });
});

describe("review vòng 1: chặn route trùng", () => {
  it("cùng provider và model hai lần → lỗi, không ghi", async () => {
    mocks.authorized.mockResolvedValue(true);
    const result = await saveJobRoutesAction({ job: "seo", routes: [CODEX, GEMINI, CODEX] });
    expect(result.error).toMatch(/trùng/i);
    expect(mocks.values).not.toHaveBeenCalled();
  });
});
