import { LogOut, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { logoutAction } from "@/app/login/actions";
import { StudioPauseHeader } from "@/components/crew/studio-pause-header";
import { PageHeader } from "@/components/ui/page-header";
import { SURFACE_CARD_CLASS as CARD_CLASS, SURFACE_ICON_BOX_CLASS as ICON_BOX_CLASS } from "@/lib/studio/constants/surface.constant";
import { MORE_DESTINATIONS, MORE_GROUPS, type MoreDestination } from "@/lib/studio/tab-bar";
import { HubSignals } from "./hub/hub-signals";

/** Cỡ biểu tượng trong thẻ. */
const TILE_ICON_SIZE = 22;

/** Cỡ biểu tượng của nút tài khoản. */
const ROW_ICON_SIZE = 20;

/** Số thẻ hiển thị trên máy tính (khối tài khoản chỉ có ở điện thoại). */
const HUB_ITEM_COUNT = MORE_DESTINATIONS.length;

/** Tiêu đề tab trình duyệt. */
export const metadata: Metadata = { title: "Hệ thống" };

/** Thẻ bấm được: đổi nền khi rê chuột. */
const TILE_CLASS = `${CARD_CLASS} flex h-full min-h-32 flex-col gap-2 p-5 transition-colors hover:border-[var(--line-strong,#343b4d)] hover:bg-[var(--panel-2,#181c26)]`;

/** Nút trong khối tài khoản. */
const ACCOUNT_ROW = "flex min-h-12 w-full items-center gap-3 rounded-[var(--r-btn,10px)] px-3 text-[15px] hover:bg-[var(--panel-2,#181c26)]";

/**
 * Một thẻ trang phụ trong lưới.
 * @param props - trang đích
 * @returns thẻ
 */
function DestinationTile({ href, label, description, icon: Icon }: MoreDestination) {
  return (
    <li>
      <Link href={href} className={TILE_CLASS}>
        <span className={ICON_BOX_CLASS}>
          <Icon size={TILE_ICON_SIZE} aria-hidden="true" />
        </span>
        <span className="truncate text-[15px] font-bold leading-snug">{label}</span>
        <span className="text-[13.5px] leading-snug text-[var(--muted,#a9a8bd)]">{description}</span>
      </Link>
    </li>
  );
}

/**
 * Khối tài khoản: tạm dừng AI và đăng xuất, chỉ cần ở điện thoại vì máy tính có sẵn ở sidebar.
 * @returns thẻ tài khoản
 */
function AccountTile() {
  return (
    <section aria-label="Tài khoản" className={`${CARD_CLASS} space-y-2 p-5 lg:hidden`}>
      <h2 className="flex items-center gap-3 text-[15px] font-bold"><span className={ICON_BOX_CLASS}><UserRound size={TILE_ICON_SIZE} aria-hidden="true" /></span>Tài khoản</h2>
      <Suspense fallback={null}><StudioPauseHeader /></Suspense>
      <form action={logoutAction}>
        <button type="submit" className={ACCOUNT_ROW}><LogOut size={ROW_ICON_SIZE} aria-hidden="true" />Đăng xuất</button>
      </form>
    </section>
  );
}

/**
 * Một nhóm trang phụ: tiêu đề kèm gợi ý và lưới thẻ.
 * @param props - nhóm
 * @returns nhóm thẻ
 */
function DestinationGroup({ group }: { group: (typeof MORE_GROUPS)[number] }) {
  const destinations = MORE_DESTINATIONS.filter((destination) => destination.group === group.key);

  return (
    <section aria-label={group.label} className="space-y-3">
      <h2 className="flex flex-wrap items-baseline gap-3 text-[15px] font-bold">{group.label}<span className="text-[13.5px] font-normal text-[var(--muted,#a9a8bd)]">{group.hint}</span></h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
        {destinations.map((destination) => (
          <DestinationTile key={destination.href} {...destination} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Tab "Hệ thống": 4 nhóm trang kỹ thuật của Studio; tạm dừng AI và đăng xuất chỉ cần ở điện thoại.
 * @returns trang Hệ thống
 */
export default function MorePage() {
  return (
    <div className="page-wrap space-y-6">
      <PageHeader title="Hệ thống" />
      <p className="-mt-3 text-[13.5px] text-[var(--muted,#a9a8bd)]">{HUB_ITEM_COUNT} mục. Bấm vào thẻ để mở.</p>
      <Suspense fallback={null}><HubSignals /></Suspense>
      {MORE_GROUPS.map((group) => (
        <DestinationGroup key={group.key} group={group} />
      ))}
      <AccountTile />
    </div>
  );
}
