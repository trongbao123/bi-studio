import type { PushSupport } from "@/lib/push/support";

export type StatusTone = "ok" | "warn" | "bad" | "idle";
export type StatusView = { tone: StatusTone; label: string };

/** Tóm tắt một nhóm tài khoản: có lỗi → bad; còn hết lượt/chưa thử → warn; toàn bộ chạy được → ok. */
export function summarizeHealth(tones: readonly StatusTone[]): StatusView {
  if (!tones.length) return { tone: "idle", label: "Chưa có" };
  const working = tones.filter((tone) => tone === "ok").length;
  const label = `${working}/${tones.length} chạy được`;
  if (tones.includes("bad")) return { tone: "bad", label };
  if (working < tones.length) return { tone: "warn", label };
  return { tone: "ok", label };
}

export type PushStatusInput = {
  hasPublicKey: boolean;
  support: PushSupport | null;
  status: "loading" | "off" | "on" | "busy";
};

/** Nhãn trạng thái thông báo đẩy trên máy đang dùng — nhìn là biết bật chưa, thiếu gì. */
export function pushStatusView({ hasPublicKey, support, status }: PushStatusInput): StatusView {
  if (!hasPublicKey) return { tone: "bad", label: "Thiếu khoá" };
  if (support === null) return { tone: "idle", label: "Đang kiểm tra" };
  if (support === "ios-install") return { tone: "warn", label: "Cần thêm vào màn hình chính" };
  if (support === "unsupported") return { tone: "bad", label: "Máy không hỗ trợ" };
  if (status === "on") return { tone: "ok", label: "Đang bật" };
  if (status === "loading") return { tone: "idle", label: "Đang kiểm tra" };
  return { tone: "idle", label: "Chưa bật" };
}
