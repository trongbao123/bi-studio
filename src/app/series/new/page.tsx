import { Suspense } from "react";
import { createSeriesAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { BUTTON_CLASS, FIELD_CLASS } from "@/components/ui/field-classes";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { channelOptions, viewChannel } from "@/lib/channel-filter";

const MIN_TARGET_WORDS = 1000;
const MAX_TARGET_WORDS = 8000;
const TARGET_WORDS_STEP = 500;

const IDEA_ROWS = 6;
const DEFAULT_TARGET_WORDS = 4000;

/** Ô chọn kênh: mặc định kênh đang xem; đọc cookie nên phải nằm trong Suspense (cacheComponents). */
async function ChannelField() {
  const [options, current] = await Promise.all([channelOptions(["chuyen-doi", "lich-su"]), viewChannel()]);
  return (
    <Select id="channel" name="channel" defaultValue={current ?? options[0]?.key} options={options.map((o) => ({ value: o.key, label: o.name }))} />
  );
}

export const maxDuration = 300;

/** Tạo truyện mới: một ô ý tưởng là đủ, AI dựng bộ khung; kênh, thể loại, số từ nằm sẵn mặc định. */
export default function NewSeriesPage() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <PageHeader title="Truyện mới" backHref="/series" />
      <p className="text-base text-muted">Gõ vài câu ý tưởng, AI dựng sẵn nhân vật, bối cảnh và tuyến truyện. Mọi thứ sửa lại được sau.</p>
      <ActionForm action={createSeriesAction} submitLabel="Tạo bộ truyện" pendingLabel="AI đang thiết kế truyện…" className="glass space-y-4 rounded-2xl p-4" buttonClassName={`${BUTTON_CLASS} w-full sm:w-auto`}>
        <div>
          <label className="label" htmlFor="idea">Ý tưởng</label>
          <textarea id="idea" name="idea" rows={IDEA_ROWS} required className="field !text-base" placeholder="Ví dụ: Người mẹ bán rau nuôi ba con ăn học, về già bị các con đùn đẩy…" />
        </div>
        <div>
          <label className="label" htmlFor="channel">Kênh</label>
          <Suspense fallback={<div className="field h-12 animate-pulse" />}>
            <ChannelField />
          </Suspense>
        </div>
        <details className="rounded-xl bg-white/[.04]">
          <summary className="flex min-h-12 cursor-pointer items-center px-3 text-base font-medium">Thể loại và độ dài (đã có mặc định)</summary>
          <div className="grid gap-4 p-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="genre">Thể loại</label>
              <input id="genre" name="genre" className={FIELD_CLASS} defaultValue="chuyện đời" />
            </div>
            <div>
              <label className="label" htmlFor="targetWords">Số từ mỗi chương</label>
              <input id="targetWords" name="targetWords" type="number" min={MIN_TARGET_WORDS} max={MAX_TARGET_WORDS} step={TARGET_WORDS_STEP} className={FIELD_CLASS} defaultValue={DEFAULT_TARGET_WORDS} />
            </div>
          </div>
        </details>
      </ActionForm>
    </div>
  );
}
