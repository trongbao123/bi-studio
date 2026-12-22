import { ArrowRight, Tv } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Bone } from "@/components/skeletons";
import { ALL_CHANNELS_VALUE, CHANNEL_BRANDS } from "@/components/shell/constants/shell.constant";
import type { ChannelCardModel } from "@/lib/home/channel-card-model";
import type { Sparkline } from "@/lib/home/sparkline";
import { CardFrame, ErrorBody, ProgressBar } from "./card-states";
import { CoverImage } from "./cover-image";
import { ANALYTICS_PATH, HEAD_ICON_SIZE, ICON_SIZE } from "./constants/home-view.constant";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { loadChannelCards } from "./load-channels";
import { loadHomeScope } from "@/lib/home/read/home-reads";
import { settleSection } from "./section";

/**
 * Biểu đồ lượt xem 28 ngày: đường liền, hai ngày cuối nét đứt vì YouTube chưa đủ số.
 * @param props - các đường vẽ
 * @returns biểu đồ nhỏ
 */
function SparkChart({ spark }: { spark: Sparkline }) {
  return (
    <svg className="ui-spark" viewBox={`0 0 ${spark.width} ${spark.height}`} preserveAspectRatio="none" role="img" aria-label="Lượt xem 28 ngày; 2 ngày cuối chưa đủ số liệu">
      <path d={spark.areaPath} fill="currentColor" opacity=".12" />
      <path d={spark.solidPath} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <path d={spark.dashedPath} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Thanh tiến độ tới mốc kiếm tiền.
 * @param props - nhãn, phần trăm và chữ số
 * @returns hàng tiến độ
 */
function GoalRow({ label, percent, text }: { label: string; percent: number; text: string }) {
  return (
    <div className="ui-goal">
      <span>{label}</span>
      <ProgressBar percent={percent} tone="ok" label={label} />
      <span className="ui-num">{text}</span>
    </div>
  );
}

/**
 * Thẻ một kênh: lượt xem 28 ngày, sparkline, CTR và giữ chân, thanh tới mốc kiếm tiền, video kế tiếp và vừa đăng.
 * @param props - thẻ kênh và cờ làm mờ khi đang lọc kênh khác
 * @returns thẻ kênh
 */
export function ChannelCardView({ model, isDimmed }: { model: ChannelCardModel; isDimmed?: boolean }) {
  const brand = CHANNEL_BRANDS[model.key];
  const action = <Link href={ANALYTICS_PATH} className="ui-seeall">Chi tiết<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>;

  return (
    <CardFrame label={model.name} title={model.name} icon={<span className="ui-mark" data-tone={brand?.tone}>{brand?.mark}</span>} action={action} className="ui-channel">
      <div className="ui-pad" data-dim={isDimmed} data-ch={model.key}>
        {model.reconnectHref && <p className="ui-reconnect"><Link href={model.reconnectHref}>Kết nối lại</Link> để xem số liệu YouTube.</p>}
        {model.hasData ? (
          <>
            <div className="ui-kv"><span className="ui-t4">Lượt xem 28 ngày</span><span><b className="ui-b">{model.viewsText}</b> {model.weekDelta && <span className="ui-delta" data-dir={model.weekDelta.direction}>{model.weekDelta.text}</span>}</span></div>
            {model.spark && <SparkChart spark={model.spark} />}
            <div className="ui-kv ui-t4"><span>CTR <b className="ui-metric" data-tone={model.ctrTone}>{model.ctrText}</b></span><span>Giữ chân P2 <b className="ui-metric" data-tone={model.min2Tone}>{model.min2Text}</b></span></div>
          </>
        ) : (
          <>
            <div className="ui-hatch" role="img" aria-label="Chưa có số liệu" />
            <p className="ui-t4">Số liệu hiện sau lần đồng bộ YouTube đầu tiên.</p>
          </>
        )}
        <div className="ui-split">
          <p className="ui-t4 ui-b">Tới mốc kiếm tiền</p>
          <GoalRow label="Giờ xem" percent={model.hoursPercent} text={model.hoursText} />
          <GoalRow label="Đăng ký" percent={model.subsPercent} text={model.subsText} />
          <div className="ui-kv ui-t4"><span>Video kế tiếp</span><b className="ui-b">{model.nextText}</b></div>
          {model.last ? (
            <div className="ui-last">
              <CoverImage src={model.last.coverUrl} text={model.last.thumbText} tile="a" className="ui-thumb-sm" />
              <div><p className="ui-b ui-clamp1">Vừa đăng · Ch.{model.last.chapterNo}</p><p className="ui-t4">{model.last.viewsText} lượt xem</p></div>
            </div>
          ) : <p className="ui-t4">Chưa đăng video nào</p>}
        </div>
      </div>
    </CardFrame>
  );
}

/**
 * Thẻ kênh khi không đọc được số liệu của kênh.
 * @param props - tên kênh
 * @returns thẻ lỗi
 */
export function ChannelCardError({ name }: { name: string }) {
  return (
    <CardFrame label={name} title={name} icon={<Tv size={HEAD_ICON_SIZE} />} role="alert" className="ui-channel">
      <ErrorBody title="Chưa có số liệu" hint="Việc hằng ngày lỗi nên số liệu chưa cập nhật." />
    </CardFrame>
  );
}

/**
 * Khung xương thẻ kênh.
 * @returns khung xương
 */
export function ChannelCardSkeleton() {
  return (
    <CardFrame label="Đang tải kênh" title="Kênh" icon={<Tv size={HEAD_ICON_SIZE} />} isBusy className="ui-channel">
      <div className="ui-sk"><Bone className="h-8 w-1/2 rounded-md" /><Bone className="h-12 w-full rounded-md" /><Bone className="h-7 w-full rounded-md" /><Bone className="h-7 w-full rounded-md" /></div>
    </CardFrame>
  );
}

/**
 * Hai thẻ kênh đang chạy; lỗi đọc chỉ làm phần số liệu hiện lỗi, thẻ không biến mất.
 * @returns hai thẻ kênh
 */
export async function ChannelSection() {
  await connection();
  const [section, scope] = await Promise.all([settleSection("thẻ kênh", () => loadChannelCards(new Date())), loadHomeScope()]);
  if (section.status === SectionStatus.Failed) {
    return <>{scope.options.map((option) => <ChannelCardError key={`channel-${option.key}`} name={option.name} />)}</>;
  }

  const selected = scope.channel ?? ALL_CHANNELS_VALUE;

  return <>{section.data.map((model) => <ChannelCardView key={`channel-${model.key}`} model={model} isDimmed={selected !== ALL_CHANNELS_VALUE && selected !== model.key} />)}</>;
}
