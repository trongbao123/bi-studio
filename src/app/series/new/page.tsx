import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { channelOptions, viewChannel } from "@/lib/channel-filter";
import { NewSeriesWizard } from "./new-series-wizard";
import { wizardChannels } from "./wizard-state";

/** Kênh mặc định khi chưa chọn kênh nào. */
const DEFAULT_CHANNEL = "chuyen-doi";

/**
 * Form tạo truyện với kênh mặc định là kênh đang xem; đọc cookie nên nằm trong Suspense (cacheComponents).
 * @returns form ba bước
 */
async function Wizard() {
  const [options, current] = await Promise.all([channelOptions(["chuyen-doi", "lich-su"]), viewChannel()]);
  const { channels, initialChannel } = wizardChannels({ options, current, fallback: DEFAULT_CHANNEL });

  return <NewSeriesWizard channels={channels} initialChannel={initialChannel} />;
}

export const maxDuration = 300;

/**
 * Tạo truyện mới theo ba bước: ý tưởng, kênh và thể loại, độ dài.
 * @returns trang tạo truyện
 */
export default function NewSeriesPage() {
  return (
    <div className="page-wrap space-y-4">
      <PageHeader title="Truyện mới" backHref="/stories" />
      <p className="text-[14px] text-muted">Ba bước, khoảng một phút. AI dựng bộ khung, bạn sửa lại được sau.</p>
      <Suspense fallback={<div className="field h-64 animate-pulse" />}>
        <Wizard />
      </Suspense>
    </div>
  );
}
