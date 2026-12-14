import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const where = vi.fn(async () => undefined);
  const set = vi.fn(() => ({ where }));
  return { where, set, db: () => ({ update: () => ({ set }) }) };
});
vi.mock("@/db", () => ({ db: mocks.db }));

import { PgDialect } from "drizzle-orm/pg-core";
import { manualRequeueValues, planVoiceFailure, resetVoiceFailStreak, voiceFailureError } from "./voice-fail-streak";
import { VoiceGiveUpError, VoiceUnavailableError } from "./voice-engines-policy";

beforeEach(() => vi.clearAllMocks());

describe("planVoiceFailure", () => {
  it("lượt đầu và lượt 2 => queued, ghi bộ đếm mới", () => {
    expect(planVoiceFailure(undefined)).toMatchObject({ status: "queued", streak: 1, metaPatch: { voiceFailStreak: 1 }, notifyOwner: false });
    expect(planVoiceFailure(1)).toMatchObject({ status: "queued", streak: 2 });
  });

  it("lượt thứ 3 liên tiếp => failed + báo chủ kênh", () => {
    expect(planVoiceFailure(2)).toMatchObject({ status: "failed", streak: 3, needsOwner: true, notifyOwner: true });
  });
});

describe("voiceFailureError", () => {
  const cause = new VoiceUnavailableError("VieNeu hỏng");

  it("còn chờ => giữ lỗi gốc để thoát mã 0", () => {
    expect(voiceFailureError(planVoiceFailure(0), cause, "Video #1")).toBe(cause);
  });

  it("chạm trần => VoiceGiveUpError (không phải VoiceUnavailableError, thoát mã 1)", () => {
    const error = voiceFailureError(planVoiceFailure(2), cause, "Video #1");
    expect(error).toBeInstanceOf(VoiceGiveUpError);
    expect(error).not.toBeInstanceOf(VoiceUnavailableError);
    expect(error.cause).toBe(cause);
    expect(error.message).toContain("3 lượt");
  });
});

describe("resetVoiceFailStreak", () => {
  it("ghi voiceFailStreak: 0 chỉ khi bộ đếm đang khác 0", async () => {
    await resetVoiceFailStreak(7);
    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(mocks.where).toHaveBeenCalledTimes(1);
  });
});

describe("manualRequeueValues (chủ kênh đưa lại hàng chờ)", () => {
  it("xếp hàng lại, xoá lỗi và đưa bộ đếm thiếu giọng về 0", () => {
    const values = manualRequeueValues();
    const { params } = new PgDialect().sqlToQuery(values.meta);
    expect(values).toMatchObject({ status: "queued", error: null });
    expect(params.map(String).join("|")).toContain('"voiceFailStreak":0');
  });
});
