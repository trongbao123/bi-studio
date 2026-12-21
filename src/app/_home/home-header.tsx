import { Plus, RotateCw } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Bone } from "@/components/skeletons";
import { NEW_STORY_HREF } from "@/lib/home/constants/home.constant";
import { ChannelSegment } from "./channel-segment";
import { ICON_SIZE } from "./constants/home-view.constant";
import { countOwnerByChannel, loadAllRows, loadHomeScope } from "@/lib/home/read/home-reads";
import { loadHomeHeader, type HomeHeader } from "./load-tasks";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { settleSection } from "./section";

/**
 * Header trang: lời chào theo giờ, ngày kèm tóm tắt số việc và nút chính; chỗ `children` dành cho bộ lọc kênh ở màn hẹp.
 * @param props - dữ liệu header và phần chèn thêm
 * @returns header
 */
export function HomeHeaderView({ header, children }: { header: HomeHeader; children?: ReactNode }) {
  const Icon = header.primary.href === NEW_STORY_HREF ? Plus : RotateCw;

  return (
    <>
      <div className="ui-hello">
        <h1 className="ui-t1">{header.greeting}</h1>
        <p className="ui-t3">{header.dateText} · {header.summary}</p>
      </div>
      <div className="ui-tools">
        {children}
        <Link href={header.primary.href} className="ui-cta"><Icon size={ICON_SIZE} aria-hidden="true" />{header.primary.label}</Link>
      </div>
    </>
  );
}

/**
 * Khung xương của header khi đang tải.
 * @returns khung xương
 */
export function HomeHeaderSkeleton() {
  return (
    <div className="ui-hello" aria-busy="true">
      <h1 className="ui-t1">Hôm nay</h1>
      <Bone className="mt-2 h-4 w-72 rounded-md" />
    </div>
  );
}

/**
 * Header khi không đọc được việc: chỉ còn tiêu đề và nút viết truyện mới.
 * @returns header rút gọn
 */
function HomeHeaderFallback() {
  return (
    <>
      <div className="ui-hello"><h1 className="ui-t1">Hôm nay</h1></div>
      <div className="ui-tools">
        <Link href={NEW_STORY_HREF} className="ui-cta"><Plus size={ICON_SIZE} aria-hidden="true" />Viết truyện mới</Link>
      </div>
    </>
  );
}

/**
 * Header của trang kèm bộ lọc kênh cho màn hẹp; lỗi đọc việc chỉ làm header rút gọn.
 * @returns header
 */
export async function HomeHeaderSection() {
  await connection();
  const now = new Date();
  const section = await settleSection("header", () => loadHomeHeader(now));
  if (section.status === SectionStatus.Failed) {
    return <HomeHeaderFallback />;
  }

  const [scope, rows] = await Promise.all([loadHomeScope(), loadAllRows()]);
  const counts = countOwnerByChannel(rows);

  return (
    <HomeHeaderView header={section.data}>
      <ChannelSegment options={scope.options} current={scope.channel} counts={counts} />
    </HomeHeaderView>
  );
}
