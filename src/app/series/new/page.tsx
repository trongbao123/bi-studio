import { PageHeader } from "@/components/page-header";
import { Suspense } from "react";
import { createSeriesAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { channelOptions, viewChannel } from "@/lib/channel-filter";

/** Ô chọn kênh: mặc định kênh đang xem; đọc cookie nên phải nằm trong Suspense (cacheComponents). */
async function ChannelField() {
  const [options, current] = await Promise.all([channelOptions(["chuyen-doi", "lich-su"]), viewChannel()]);
  return (
    <select id="channel" name="channel" className="field" defaultValue={current ?? options[0]?.key}>
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

export const maxDuration = 300;

export default function NewSeriesPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader eyebrow="Bước 1 · Ý tưởng" title="Truyện mới" description="Gõ vài câu ý tưởng — AI dựng sẵn bộ khung (nhân vật, bối cảnh, tuyến truyện). Mọi thứ sửa lại được sau." />
      <ActionForm action={createSeriesAction} submitLabel="Tạo story bible" pendingLabel="AI đang thiết kế truyện…" className="card glow-ring space-y-4">
        <div>
          <label className="label" htmlFor="idea">
            Ý tưởng
          </label>
          <textarea
            id="idea"
            name="idea"
            rows={5}
            required
            className="field"
            placeholder="Ví dụ: Người mẹ bán rau nuôi ba con ăn học, về già bị các con đùn đẩy…"
          />
        </div>
        <div>
          <label className="label" htmlFor="channel">
            Kênh
          </label>
          <Suspense fallback={<div className="field h-[38px] animate-pulse" />}>
            <ChannelField />
          </Suspense>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="genre">
              Thể loại
            </label>
            <input id="genre" name="genre" className="field" defaultValue="chuyện đời" />
          </div>
          <div>
            <label className="label" htmlFor="targetWords">
              Số từ mỗi chương
            </label>
            <input id="targetWords" name="targetWords" type="number" min={1000} max={8000} step={500} className="field" defaultValue={4000} />
          </div>
        </div>
      </ActionForm>
    </div>
  );
}
