import { DAILY_LIMIT, lampOf, type Lamp, type SourceDay } from "@/lib/ai/sources";
import { imageQuotaOf } from "./image-quota";
import type { LiveStatus } from "./types";

/** Trạng thái đèn khi nguồn đã chạm giới hạn. */
export const EXHAUSTED_LAMP: Lamp = "limited";

/** Đèn khi có nguồn hết lượt nhưng nguồn dự phòng còn chạy. */
const PARTIAL_LAMP: Lamp = "partial";

/** Đèn khi nguồn đang được dùng. */
const ACTIVE_LAMP: Lamp = "active"; // clean-scan-allow: Lamp là union của sources.ts (ngoài phạm vi), không có enum

/** Đèn khi hôm nay chưa dùng nguồn nào. */
const IDLE_LAMP: Lamp = "idle"; // clean-scan-allow: Lamp là union của sources.ts (ngoài phạm vi), không có enum

/** Khoá đèn gộp các nguồn vẽ ảnh. */
const IMAGES_LAMP_KEY = "images";

/** Đèn khi nguồn chưa kết nối. */
const OFF_LAMP: Lamp = "off"; // clean-scan-allow: Lamp là union của sources.ts (ngoài phạm vi), không có enum

/** Văn bản chip khi mọi nguồn AI đều chưa kết nối. */
const AI_OFFLINE_TEXT = "AI chưa kết nối";

/** Văn bản chip khi không nguồn AI nào hết lượt. */
const AI_OK_TEXT = "AI ổn";

/** Tóm tắt các đèn AI thành một chip chữ. */
export type AiStatusSummary = {
  /** `true` khi có nguồn kết nối và không nguồn nào hết lượt. */
  ok: boolean;
  /** `false` khi mọi đèn đều chưa kết nối. */
  connected: boolean;
  /** "AI ổn" hoặc "<nguồn, nguồn> hết lượt". */
  text: string;
};

export type BrandLamp = {
  key: string;
  label: string;
  brand: "claude" | "openai" | "gemini" | "cloudflare";
  lamp: Lamp;
  calls: number;
  limit?: number;
  note?: string;
};

/** Đèn của các nguồn ảnh gộp: đỏ khi mọi nguồn hết, vàng khi một phần, xanh khi có gọi, xám khi chưa dùng. */
function mergedLamp(day: SourceDay | undefined): Lamp {
  const byPriority: { hit: boolean; lamp: Lamp }[] = [
    { hit: Boolean(day?.limited), lamp: EXHAUSTED_LAMP },
    { hit: Boolean(day?.partial), lamp: PARTIAL_LAMP },
    { hit: Boolean(day?.calls), lamp: ACTIVE_LAMP },
  ];
  const matched = byPriority.find((candidate) => candidate.hit);

  return matched?.lamp ?? IDLE_LAMP;
}

/** Ảnh: đèn theo các nguồn trong cấu hình vẽ ảnh — đỏ khi mọi nguồn đó hết lượt, nguồn chưa có dòng hôm nay là còn lượt. */
function imagesLamp({ today, imageRoutes }: Pick<LiveStatus, "today" | "imageRoutes">): BrandLamp {
  const quota = imageQuotaOf(today, imageRoutes);
  const day: SourceDay = { calls: quota.calls, limited: quota.exhausted, partial: quota.anyLimited && !quota.exhausted, models: [] };
  const lamp = mergedLamp(day);
  const note = `Nguồn vẽ: ${imageRoutes.join(", ") || "chưa cấu hình"} · ${quota.calls} lượt`;

  return { key: IMAGES_LAMP_KEY, label: "Ảnh", brand: "openai", lamp, calls: quota.calls, note };
}

/** Năm đèn hạn mức trên thanh trên cùng — thuần, dùng cho cả lần render server đầu tiên lẫn cập nhật realtime ở client. */
export function buildLamps({ today, cliOk, imageRoutes }: Pick<LiveStatus, "today" | "cliOk" | "imageRoutes">): BrandLamp[] {
  const lamps: BrandLamp[] = [
    { key: "claude", label: "Claude", brand: "claude", lamp: lampOf(today["claude-plan"], cliOk.claude), calls: today["claude-plan"]?.calls ?? 0, note: "gói không công bố số lượt" },
    { key: "chatgpt", label: "ChatGPT", brand: "openai", lamp: lampOf(today["chatgpt-plan"], cliOk.chatgpt), calls: today["chatgpt-plan"]?.calls ?? 0, note: "gói không công bố số lượt" },
    {
      key: "gemini", label: "Gemini", brand: "gemini", lamp: lampOf(today["gemini-free"], true),
      calls: today["gemini-free"]?.calls ?? 0, limit: DAILY_LIMIT["gemini-free"], note: "họ flash ~20/ngày; model lite/gemma có lượt riêng",
    },
    {
      key: "voice", label: "Giọng", brand: "gemini", lamp: lampOf(today.voice, true),
      calls: today.voice?.calls ?? 0, limit: DAILY_LIMIT.voice, note: "model giọng chính 10/ngày; hết thì sang model dự phòng",
    },
    imagesLamp({ today, imageRoutes }),
  ];

  return lamps;
}

/** Gộp các đèn thành một chip chữ; đèn `partial` (đang chạy dự phòng) vẫn tính là ổn, đèn `off` (chưa kết nối) bị bỏ qua. */
export function aiStatusSummary(lamps: BrandLamp[]): AiStatusSummary {
  const connected = lamps.filter((lamp) => lamp.lamp !== OFF_LAMP);
  if (!connected.length) return { ok: false, connected: false, text: AI_OFFLINE_TEXT };

  const exhaustedLabels = connected.filter((lamp) => lamp.lamp === EXHAUSTED_LAMP).map((lamp) => lamp.label);
  if (!exhaustedLabels.length) return { ok: true, connected: true, text: AI_OK_TEXT };

  const text = `${exhaustedLabels.join(", ")} hết lượt`;

  return { ok: false, connected: true, text };
}

/** `true` khi mọi nguồn vẽ ảnh đã chạm giới hạn hôm nay (đèn "Ảnh" đỏ). */
export function isImageQuotaExhausted(lamps: BrandLamp[]): boolean {
  return lamps.some((lamp) => lamp.key === IMAGES_LAMP_KEY && lamp.lamp === EXHAUSTED_LAMP);
}
