"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { detectPushSupport, urlBase64ToBytes, type PushSupport } from "@/lib/push/support";

const SW_PATH = "/sw.js";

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

  return (
    <section className="glass reveal space-y-3 rounded-2xl p-5">
      <div>
        <h2 className="font-semibold">Thông báo trên điện thoại</h2>
        <p className="text-xs text-muted">
          Nhận thông báo đẩy từ Studio (thêm vào Telegram). Hiện có {subscribedCount} máy đã đăng ký.
        </p>
      </div>
      {!publicKey && <p className="text-sm text-muted">Chưa có khoá VAPID — đặt VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT ở ô key bên dưới rồi tải lại trang.</p>}
      {publicKey && support === "ios-install" && (
        <p className="text-sm">
          Trên iPhone, hãy mở Studio bằng Safari → bấm <b>Chia sẻ</b> → <b>Thêm vào MH chính</b> → mở Studio từ biểu tượng mới trên màn hình chính, rồi quay lại đây để bật thông báo (cần iOS 16.4 trở lên).
        </p>
      )}
      {publicKey && support === "unsupported" && <p className="text-sm text-muted">Trình duyệt này không hỗ trợ thông báo đẩy.</p>}
      {publicKey && support === "ready" && (
        <div className="flex flex-wrap items-center gap-2">
          {status !== "on" ? (
            <button type="button" className="btn-secondary" disabled={status === "loading" || status === "busy"} onClick={enable}>
              Bật thông báo trên máy này
            </button>
          ) : (
            <>
              <button type="button" className="btn-secondary" onClick={sendTest}>Gửi thử</button>
              <button type="button" className="btn-secondary" onClick={disable}>Tắt trên máy này</button>
            </>
          )}
        </div>
      )}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </section>
  );
}
