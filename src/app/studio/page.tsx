import { LogOut } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { logoutAction } from "@/app/login/actions";
import { StudioPauseHeader } from "@/components/crew/studio-pause-header";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { MORE_DESTINATIONS, MORE_GROUPS, type MoreDestination } from "@/lib/studio/tab-bar";

const TILE_ICON_SIZE = 22;
const ROW_ICON_SIZE = 20;

/** Tiêu đề tab trình duyệt. */
export const metadata: Metadata = { title: "Hệ thống" };

const ACCOUNT_ROW = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-base hover:bg-white/[.05]";

/** Một thẻ trang phụ trong lưới. */
function DestinationTile({ href, label, description, icon: Icon }: MoreDestination) {
  return (
    <li>
      <Link href={href} className="glass flex h-full min-h-32 flex-col gap-2 rounded-2xl p-4 transition-colors hover:bg-white/[.06] active:bg-white/[.08]">
        <span className="grid size-11 place-items-center rounded-xl bg-indigo-400/15 text-indigo-200">
          <Icon size={TILE_ICON_SIZE} aria-hidden="true" />
        </span>
        <span className="text-base font-semibold leading-snug">{label}</span>
        <span className="text-sm leading-snug text-muted">{description}</span>
      </Link>
    </li>
  );
}

/** Một nhóm trang phụ: tiêu đề và lưới thẻ. */
function DestinationGroup({ group }: { group: (typeof MORE_GROUPS)[number] }) {
  const destinations = MORE_DESTINATIONS.filter((destination) => destination.group === group.key);

  return (
    <section aria-label={group.label} className="space-y-3">
      <h2 className="text-xl font-bold">{group.label}</h2>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
        {destinations.map((destination) => (
          <DestinationTile key={destination.href} {...destination} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Tab "Hệ thống": trang kỹ thuật của Studio chia nhóm; tạm dừng AI và đăng xuất chỉ cần ở điện thoại (máy tính dùng sidebar).
 * @returns trang Hệ thống
 */
export default function MorePage() {
  return (
    <div className="page-wrap space-y-6">
      <PageHeader title="Hệ thống" />
      {MORE_GROUPS.map((group) => (
        <DestinationGroup key={group.key} group={group} />
      ))}
      <Section title="Tài khoản" className="lg:hidden">
        <div className="space-y-2">
          <Suspense fallback={null}><StudioPauseHeader /></Suspense>
          <form action={logoutAction}>
            <button type="submit" className={ACCOUNT_ROW}><LogOut size={ROW_ICON_SIZE} aria-hidden="true" />Đăng xuất</button>
          </form>
        </div>
      </Section>
    </div>
  );
}
