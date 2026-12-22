import { connection } from "next/server";
import { Suspense } from "react";
import { AiRoutingEditor } from "@/components/ai-routing-editor";
import { loadImageRouting } from "@/lib/ai";
import { secretStatus } from "@/lib/secrets";
import { loadCliStatus } from "@/lib/ai/cli-status";
import { FacebookConnect } from "@/components/facebook-connect";
import { listFacebookPages } from "@/lib/facebook";
import { PushSettings } from "@/components/push-settings";
import { countPushSubscriptions } from "@/lib/push/send";
import { readQuotaAlertPref } from "@/lib/quota-alert-store";
import { QuotaAlertToggle } from "./quota-alert-toggle";

export default function AiSettingsPage() {
  return (
    <div className="page-wrap space-y-5">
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
  const [secrets, images, cli] = await Promise.all([secretStatus(), loadImageRouting(), loadCliStatus()]);
  const pages = await listFacebookPages().catch(() => []);
  const pushCount = await countPushSubscriptions().catch(() => 0);
  const quotaAlertEnabled = await readQuotaAlertPref().catch(() => false);

  return (
    <AiRoutingEditor
      initialImages={images}
      secrets={secrets}
      cli={cli}
      push={<><PushSettings publicKey={process.env.VAPID_PUBLIC_KEY ?? null} subscribedCount={pushCount} /><QuotaAlertToggle initialEnabled={quotaAlertEnabled} /></>}
      facebook={<FacebookConnect connected={pages} />}
    />
  );
}
