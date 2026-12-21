import { describe, expect, it } from "vitest";
import { bySource } from "@/lib/ai/sources";
import type { LiveStatus } from "@/lib/live/types";
import { machineAlertOf } from "./machine-alert";

const BASE: LiveStatus = { rendering: null, kaggle: null, queued: 0, today: {}, cliOk: { claude: true, chatgpt: true }, imageRoutes: ["codex"] };

describe("machineAlertOf", () => {
  it("AC-17: ổn thì không có cảnh báo", () => {
    expect(machineAlertOf(BASE)).toBeNull();
  });

  it("AC-17: hết lượt vẽ ảnh kèm số video chờ, dẫn tới /usage", () => {
    const status: LiveStatus = { ...BASE, queued: 3, today: bySource([{ day: "2026-12-22", model: "gpt-image (gói)", calls: 0, limited: true }]) };
    const alert = machineAlertOf(status);

    expect(alert?.text).toBe("Ảnh AI hết lượt · 3 video đang chờ");
    expect(alert?.href).toBe("/usage");
  });
});
