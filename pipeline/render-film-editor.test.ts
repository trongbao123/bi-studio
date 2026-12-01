import { describe, expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot } from "@/lib/crew/edl";
import type { CrewJobCtx, CrewRecorder } from "./crew";

// `runLifeFilmEditor` (render.ts) KHÔNG được phép làm hỏng render dù lỗi ở đâu — mô phỏng lỗi hạ tầng sớm
// nhất có thể gọi tới (textProvider() ném ngay khi gọi, trước khi chạm AI thật) để kiểm toàn chuỗi try/catch.
vi.mock("@/lib/ai", () => ({
  textProvider: () => {
    throw new Error("thiếu secret AI (mô phỏng lỗi hạ tầng)");
  },
}));

/** Tay cầm `CrewRecorder` giả — ghi lại role/ctx đã `start`, `done`/`fail` là spy; không cần DB (cùng khuôn pipeline/history-render.test.ts). */
function fakeRecorder() {
  const started: { role: string; ctx: CrewJobCtx }[] = [];
  const failed: unknown[] = [];
  const recorder = {
    start: vi.fn(async (role: string, ctx: CrewJobCtx) => {
      started.push({ role, ctx });
      return {
        done: vi.fn(async () => {}),
        returned: vi.fn(async () => {}),
        fail: vi.fn(async (e: unknown) => {
          failed.push(e);
        }),
        skip: vi.fn(async () => {}),
      };
    }),
  } as unknown as CrewRecorder;
  return { recorder, started, failed };
}

describe("runLifeFilmEditor — không bao giờ làm hỏng render video dài chuyện đời", () => {
  it("textProvider() ném lỗi hạ tầng → KHÔNG ném lên renderVideo, trả defaultEdl, ghi crew_jobs fail (warn-only)", async () => {
    const { runLifeFilmEditor } = await import("./render");
    const { recorder, started, failed } = fakeRecorder();
    const scenes = [{ start: 0, end: 20 }, { start: 20, end: 40 }];

    // Thư mục không tồn tại: đọc lại `edl.json` cache (cũng lỗi, bỏ qua) rồi mới chạm textProvider() — cả
    // hai lỗi hạ tầng trên đường đi đều không được ném ra ngoài.
    const edl = await runLifeFilmEditor({ scenes, cues: [], seconds: 40, dir: "/__khong-ton-tai__/edl-test", recorder, ctx: {} });

    const shots: DirectorShot[] = scenes.map((sc, i) => ({ id: shotIdOf(i), start: sc.start, end: sc.end }));
    expect(edl).toEqual(defaultEdl(shots, "chuyen-doi"));
    expect(started.map((s) => s.role)).toEqual(["film-editor"]);
    expect(failed).toHaveLength(1);
  });
});
