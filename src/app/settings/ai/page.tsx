import { PageHeader } from "@/components/page-header";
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
    <div className="space-y-4">
      <PageHeader
        compact
        title="Cài đặt AI"
        description="Mỗi việc có danh sách AI theo ưu tiên; AI đầu lỗi thì chuyển sang AI kế tiếp."
      />
      <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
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
    <>
      {/* Đặt TRƯỚC trình chỉnh AI: trình chỉnh có thanh "Lưu cài đặt" cố định ở đáy màn hình và chỉ chừa chỗ ở cuối chính nó. */}
      <PushSettings publicKey={process.env.VAPID_PUBLIC_KEY ?? null} subscribedCount={pushCount} />
      <FacebookConnect connected={pages} />
      <AiRoutingEditor initial={routing} initialImages={images} available={withCliStatus(availableProviders(), cli)} secrets={secrets} cli={cli} />
    </>
  );
}
