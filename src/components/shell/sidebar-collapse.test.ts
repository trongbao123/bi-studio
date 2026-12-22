import { describe, expect, it } from "vitest";
import { machineDotOf, machineTooltipOf } from "./machine-tooltip";
import { SIDEBAR_COLLAPSED_KEY, readSidebarCollapsed } from "./sidebar-collapse";

const storageOf = (entries: Record<string, string>) => ({ getItem: (key: string) => entries[key] ?? null });

describe("readSidebarCollapsed", () => {
  it("AC-5 [YC-1]: chưa lưu gì thì menu mở rộng", () => {
    expect(readSidebarCollapsed(storageOf({}))).toBe(false);
  });

  it("AC-5 [YC-1]: trạng thái thu gọn lưu từ bản cũ trước redesign bị bỏ, menu mở rộng", () => {
    expect(readSidebarCollapsed(storageOf({ "studio.sidebar.collapsed": "1" }))).toBe(false);
  });

  it("AC-5 [YC-1]: lựa chọn thu gọn lưu sau redesign được nhớ; lưu 0 thì mở rộng", () => {
    expect(readSidebarCollapsed(storageOf({ [SIDEBAR_COLLAPSED_KEY]: "1" }))).toBe(true);
    expect(readSidebarCollapsed(storageOf({ [SIDEBAR_COLLAPSED_KEY]: "0" }))).toBe(false);
  });

  it("AC-5 [YC-1]: đọc kho lưu lỗi thì mở rộng, không ném lỗi", () => {
    const broken = { getItem: () => { throw new Error("blocked"); } };

    expect(readSidebarCollapsed(broken)).toBe(false);
  });
});

describe("machineTooltipOf", () => {
  const rendering = { id: 12, number: 39, pct: 58, live: "Dựng clip", updatedAt: "" };

  it("AC-3 [YC-1]: đang dựng thì tooltip 'Máy đang dựng Ch.39 · 58%'", () => {
    expect(machineTooltipOf({ rendering, queued: 0, alert: null })).toBe("Máy đang dựng Ch.39 · 58%");
  });

  it("AC-3 [YC-1]: đang dựng chưa có phần trăm thì chỉ nêu chương; máy rảnh nêu rảnh; có hàng chờ thì nêu hàng chờ", () => {
    expect(machineTooltipOf({ rendering: { ...rendering, pct: null }, queued: 0, alert: null })).toBe("Máy đang dựng Ch.39");
    expect(machineTooltipOf({ rendering: null, queued: 0, alert: null })).toBe("Máy đang rảnh");
    expect(machineTooltipOf({ rendering: null, queued: 2, alert: null })).toBe("Máy đang chờ dựng · hàng chờ 2");
  });

  it("AC-3 [YC-1]: có cảnh báo thì tooltip nối câu cảnh báo", () => {
    const alert = { text: "Ảnh AI hết lượt", href: "/studio/usage" };

    expect(machineTooltipOf({ rendering: null, queued: 0, alert })).toBe("Máy đang rảnh · Ảnh AI hết lượt");
  });
});

describe("machineDotOf", () => {
  it("AC-3 [YC-1]: chấm đỏ khi cảnh báo, xanh khi đang chạy, xám khi rảnh", () => {
    const rendering = { id: 12, number: 39, pct: 58, live: "Dựng clip", updatedAt: "" };
    const alert = { text: "x", href: "/x" };

    expect(machineDotOf({ rendering, alert })).toBe("alert");
    expect(machineDotOf({ rendering, alert: null })).toBe("run");
    expect(machineDotOf({ rendering: null, alert: null })).toBe("idle");
  });
});
