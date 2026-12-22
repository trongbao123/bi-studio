import { ArrowRight, Film, ImageIcon } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Bone } from "@/components/skeletons";
import type { RenderCardModel } from "@/lib/home/render-card-model";
import { CardFrame, EmptyBody, ErrorBody, ProgressBar } from "./card-states";
import { HEAD_ICON_SIZE, ICON_SIZE, MACHINE_IDLE_TITLE, RENDER_ARIA_LABEL } from "./constants/home-view.constant";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { loadRenderCard } from "./load-render";
import { settleSection } from "./section";

/**
 * Đường tới hàng chờ ở tiêu đề thẻ.
 * @param props - hàng chờ và đích
 * @returns liên kết
 */
function QueueLink({ model }: { model: RenderCardModel }) {
  const label = model.queued > 0 ? `Hàng chờ ${model.queued}` : "Hàng chờ";

  return <Link href={model.queueHref} className="ui-seeall">{label}<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>;
}

/**
 * Thẻ "Đang dựng": chương đang dựng với phần trăm và bước, hàng chờ, chờ vẽ ảnh trên web; rảnh thì ghi Máy rảnh.
 * @param props - thẻ đã tính xong
 * @returns thẻ
 */
export function RenderCardView({ model }: { model: RenderCardModel }) {
  const frame = { label: RENDER_ARIA_LABEL, title: "Đang dựng", icon: <Film size={HEAD_ICON_SIZE} />, action: <QueueLink model={model} />, className: "ui-render" };
  if (model.isIdle) {
    return (
      <CardFrame {...frame}>
        <EmptyBody title={MACHINE_IDLE_TITLE} hint="Video chương đã duyệt sẽ vào hàng dựng ngay." />
      </CardFrame>
    );
  }

  return (
    <CardFrame {...frame}>
      <div className="ui-pad">
        {model.chapterNo !== null && (
          <>
            <p className="ui-sub"><i className="ui-cdot" data-ch={model.channel ?? ""} aria-hidden="true" /><span>Ch.{model.chapterNo}</span></p>
            {model.title && <p className="ui-b ui-clamp2">{model.title}</p>}
            <div className="ui-bigpct">
              <b>{model.pct === null ? "…" : `${model.pct}%`}</b>
              {model.stepText && <span className="ui-t4">{model.stepText}</span>}
            </div>
            {model.pct !== null && <ProgressBar percent={model.pct} tone="run" />}
          </>
        )}
        {model.web && (
          <div className="ui-split">
            <div className="ui-kv"><span className="ui-sub"><ImageIcon size={ICON_SIZE} aria-hidden="true" /><b>Chờ vẽ ảnh (web)</b></span><span className="ui-chip" data-tone="warn">Chờ extension</span></div>
            <p className="ui-sub"><i className="ui-cdot" data-ch={model.web.channel} aria-hidden="true" /><span className="ui-clamp1">Ch.{model.web.chapterNo} · {model.web.title}</span></p>
            <div className="ui-kv"><ProgressBar percent={model.web.percent} tone="accent" /><span className="ui-t4">{model.web.done}/{model.web.total} ảnh</span></div>
          </div>
        )}
      </div>
    </CardFrame>
  );
}

/**
 * Thẻ đang dựng khi không đọc được hàng dựng.
 * @returns thẻ lỗi
 */
export function RenderCardError() {
  return (
    <CardFrame label={RENDER_ARIA_LABEL} title="Đang dựng" icon={<Film size={HEAD_ICON_SIZE} />} role="alert" className="ui-render">
      <ErrorBody title="Không đọc được hàng dựng" hint="Máy dựng vẫn có thể đang chạy. Thử lại sau ít giây." />
    </CardFrame>
  );
}

/**
 * Khung xương thẻ đang dựng.
 * @returns khung xương
 */
export function RenderCardSkeleton() {
  return (
    <CardFrame label={RENDER_ARIA_LABEL} title="Đang dựng" icon={<Film size={HEAD_ICON_SIZE} />} isBusy className="ui-render">
      <div className="ui-sk"><Bone className="h-4 w-4/5 rounded-md" /><Bone className="h-2 w-full rounded-md" /><Bone className="h-14 w-full rounded-md" /></div>
    </CardFrame>
  );
}

/**
 * Thẻ đang dựng; lỗi đọc chỉ làm thẻ này hiện trạng thái lỗi.
 * @returns thẻ
 */
export async function RenderSection() {
  await connection();
  const section = await settleSection("hàng dựng", () => loadRenderCard());
  if (section.status === SectionStatus.Failed) {
    return <RenderCardError />;
  }

  return <RenderCardView model={section.data} />;
}
