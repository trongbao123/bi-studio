"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { SettingsGroup } from "@/components/settings-group";
import { pushStatusView } from "@/lib/settings-status";
import { detectPushSupport, urlBase64ToBytes, type PushSupport } from "@/lib/push/support";

const SW_PATH = "/sw.js";
const ICON_SIZE = 22;
const BTN = "flex min-h-12 items-center justify-center !text-base";

type Status = "loading" | "off" | "on" | "busy";

const subscribeNothing = () => () => {};
const readServerSupport = (): PushSupport | null => null;

function readSupport(): PushSupport {
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || iosStandalone;
  const hasPushApi = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return detectPushSupport({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, standalone, hasPushApi });
}

async function postJson(url: string, body?: unknown): Promise<Response> {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
}

type PushControlsProps = { status: Status; onEnable: () => void; onDisable: () => void; onTest: () => void };

/** Nút to bấm bằng ngón tay: chưa bật → Bật; đã bật → Gửi thử và Tắt. */
function PushControls({ status, onEnable, onDisable, onTest }: PushControlsProps) {
  const busy = status === "loading" || status === "busy";
  if (status !== "on") {
    return (
      <button type="button" className={`${BTN} btn-primary`} disabled={busy} onClick={onEnable}>
        {status === "busy" ? "Đang bật…" : "Bật thông báo trên máy này"}
      </button>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <button type="button" className={`${BTN} btn-primary`} disabled={busy} onClick={onTest}>Gửi thử</button>
      <button type="button" className={`${BTN} btn-secondary`} disabled={busy} onClick={onDisable}>Tắt trên máy này</button>
    </div>
  );
}

/** Bật/tắt Web Push trên máy đang dùng. iOS chỉ cho phép khi Studio đã được thêm vào màn hình chính. */
export function PushSettings({ publicKey, subscribedCount }: { publicKey: string | null; subscribedCount: number }) {
  const support = useSyncExternalStore(subscribeNothing, readSupport, readServerSupport);
  const [status, setStatus] = useState<Status>("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (support !== "ready") return;
    navigator.serviceWorker
      .register(SW_PATH)
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setStatus(sub ? "on" : "off"))
      .catch(() => setStatus("off"));
  }, [support]);

  async function enable() {
    if (!publicKey) return;
    setStatus("busy");
    setMessage("");
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setStatus("off");
        setMessage("Bạn chưa cho phép thông báo. Vào Cài đặt của máy → Thông báo → Bi-Studio để bật.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(publicKey) }));
      const saved = await postJson("/api/push/subscribe", sub.toJSON());
      if (!saved.ok) throw new Error(`Máy chủ trả ${saved.status}`);
      setStatus("on");
      setMessage("Đã bật thông báo trên máy này.");
    } catch (e) {
      setStatus("off");
      setMessage(`Không bật được: ${e instanceof Error ? e.message : "lỗi không rõ"}`);
    }
  }

  async function disable() {
    setStatus("busy");
    setMessage("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await postJson("/api/push/unsubscribe", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setStatus("off");
      setMessage("Đã tắt thông báo trên máy này.");
    } catch (e) {
      setStatus("on");
      setMessage(`Không tắt được: ${e instanceof Error ? e.message : "lỗi không rõ"}`);
    }
  }

  async function sendTest() {
    setMessage("Đang gửi thử…");
    try {
      const reply = await postJson("/api/push/test");
      const outcome = (await reply.json()) as { configured?: boolean; sent?: number };
      if (!reply.ok) setMessage(`Gửi thử lỗi (${reply.status}).`);
      else if (!outcome.configured) setMessage("Máy chủ chưa có khoá VAPID nên chưa gửi được.");
      else setMessage(`Đã gửi tới ${outcome.sent ?? 0} máy.`);
    } catch {
      setMessage("Gửi thử lỗi — kiểm tra mạng.");
    }
  }

  const view = pushStatusView({ hasPublicKey: Boolean(publicKey), support, status });
  return (
    <SettingsGroup
      title="Thông báo điện thoại"
      icon={<BellRing size={ICON_SIZE} aria-hidden="true" />}
      status={view}
      defaultOpen
      hint={`Studio báo thẳng lên máy khi có video chờ duyệt hoặc lỗi. Hiện có ${subscribedCount} máy đã đăng ký.`}
    >
      {!publicKey && <p className="text-base">Chưa có khoá VAPID. Đặt VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT ở mục Key và dịch vụ rồi tải lại trang.</p>}
      {publicKey && support === "ios-install" && (
        <p className="text-base leading-relaxed">
          Trên iPhone: mở Studio bằng Safari, bấm <b>Chia sẻ</b>, chọn <b>Thêm vào MH chính</b>, rồi mở Studio từ biểu tượng mới và quay lại đây để bật (cần iOS 16.4 trở lên).
        </p>
      )}
      {publicKey && support === "unsupported" && <p className="text-base">Trình duyệt này không hỗ trợ thông báo đẩy.</p>}
      {publicKey && support === "ready" && <PushControls status={status} onEnable={enable} onDisable={disable} onTest={sendTest} />}
      {message && <p role="status" className="text-base text-muted">{message}</p>}
    </SettingsGroup>
  );
}
