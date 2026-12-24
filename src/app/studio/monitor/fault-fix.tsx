import Link from "next/link";
import { rerenderAction, retryPublishAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { FaultFix } from "@/lib/studio/monitor/enums/FaultFix.enum";
import type { MonitorFault } from "@/lib/studio/monitor/monitor.types";

const MAIN_BUTTON = "mon-btn mon-primary";

function fixHref({ fix, channel, videoId }: MonitorFault): string {
  if (fix === FaultFix.ReconnectYoutube) {
    const channelParam = encodeURIComponent(channel);

    return `/api/youtube/connect?channel=${channelParam}`;
  }

  return fix === FaultFix.SignInAi ? "/settings/ai" : `/videos/${videoId}`;
}

/**
 * Đúng một nút sửa cho một mục hỏng.
 * @param props - mục hỏng
 * @returns nút gọi server hoặc liên kết
 */
export function FaultFixButton({ fault }: Readonly<{ fault: MonitorFault }>) {
  const { fix, fixLabel, videoId } = fault;
  if (fix === FaultFix.Rerender) {
    return <ActionForm action={rerenderAction.bind(null, videoId)} submitLabel={fixLabel} buttonClassName={MAIN_BUTTON} />;
  }

  if (fix === FaultFix.Republish) {
    return <ActionForm action={retryPublishAction.bind(null, videoId)} submitLabel={fixLabel} buttonClassName={MAIN_BUTTON} />;
  }

  const href = fixHref(fault);

  return fix === FaultFix.ReconnectYoutube ? <a href={href} className={MAIN_BUTTON}>{fixLabel}</a> : <Link href={href} className={MAIN_BUTTON}>{fixLabel}</Link>;
}
