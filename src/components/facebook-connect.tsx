"use client";

import { Share2 } from "lucide-react";
import { connectFacebookAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { SettingsGroup } from "@/components/settings-group";

export type FacebookPageStatus = { channel: string; pageName: string; pageId: string };

const ICON_SIZE = 22;
const FIELD = "field min-h-12 !text-base";

/** Kết nối Page Facebook cho kênh: dán user token từ Graph API Explorer, server đổi ra token Page không hết hạn. */
export function FacebookConnect({ connected }: { connected: FacebookPageStatus[] }) {
  const status = connected.length ? { tone: "ok" as const, label: `Đã nối ${connected.length} Page` } : { tone: "warn" as const, label: "Chưa kết nối" };
  return (
    <SettingsGroup
      title="Facebook Page"
      icon={<Share2 size={ICON_SIZE} aria-hidden="true" />}
      status={status}
      hint="Cần FB_APP_ID và FB_APP_SECRET ở mục Key và dịch vụ. Vào Graph API Explorer, chọn app, lấy User Token với quyền pages_show_list, pages_read_engagement, pages_manage_posts, publish_video rồi dán vào ô cuối. Token này chỉ dùng một lần, không được lưu."
    >
      {connected.length > 0 && (
        <ul className="space-y-2">
          {connected.map((c) => (
            <li key={c.channel} className="rounded-xl bg-emerald-400/10 px-3 py-2.5 text-base">
              <span className="font-semibold text-emerald-200">Đã kết nối</span> · {c.channel} → {c.pageName}
              <span className="block break-all text-sm text-muted">{c.pageId}</span>
            </li>
          ))}
        </ul>
      )}
      <ActionForm action={connectFacebookAction} submitLabel="Kết nối" pendingLabel="Đang kết nối…" className="space-y-3" buttonClassName="min-h-12 w-full !text-base sm:w-auto">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-muted">Khoá kênh</span>
          <input name="channel" defaultValue="lich-su" className={FIELD} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-muted">Page ID</span>
          <input name="pageId" defaultValue="1514543635066059" inputMode="numeric" className={FIELD} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-muted">User token</span>
          <input name="userToken" type="password" autoComplete="off" spellCheck={false} placeholder="Dán token vào đây" className={FIELD} />
        </label>
      </ActionForm>
    </SettingsGroup>
  );
}
