import { connection } from "next/server";
import { Suspense } from "react";
import { AiRoutingEditor } from "@/components/ai-routing-editor";
import { availableProviders, loadImageRouting, loadRouting } from "@/lib/ai";
import { secretStatus } from "@/lib/secrets";
import { loadCliStatus, withCliStatus } from "@/lib/ai/cli-status";
import { FacebookConnect } from "@/components/facebook-connect";
import { listFacebookPages } from "@/lib/facebook";
import { PushSettings } from "@/components/push-settings";
import { countPushSubscriptions } from "@/lib/push/send";

export default function AiSettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <header className="space-y-1">
        <h1 className="display text-4xl sm:text-5xl">Cài đặt</h1>
        <p className="text-base text-muted">Thông báo, tài khoản AI và kết nối của Studio.</p>
      </header>
      <Suspense fallback={<p role="status" className="text-base text-muted">Đang tải…</p>}>
        <Editor />
      </Suspense>
    </div>
  );
}

async function Editor() {
  await connection();
  // Bốn truy vấn độc lập → một vòng song song (trước: secretStatus rồi mới tới ba cái còn lại).
  const [secrets, routing, images, cli] = await Promise.all([secretStatus(), loadRouting(true), loadImageRouting(), loadCliStatus()]);
  const pages = await listFacebookPages().catch(() => []);
  const pushCount = await countPushSubscriptions().catch(() => 0);
  return (
    <AiRoutingEditor
      initial={routing}
      initialImages={images}
      available={withCliStatus(availableProviders(), cli)}
      secrets={secrets}
      cli={cli}
      push={<PushSettings publicKey={process.env.VAPID_PUBLIC_KEY ?? null} subscribedCount={pushCount} />}
      facebook={<FacebookConnect connected={pages} />}
    />
  );
}
