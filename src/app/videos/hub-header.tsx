import { Columns3, List, Plus } from "lucide-react";
import Link from "next/link";
import { VideoSearch } from "@/components/video-search";
import { HUB_KINDS, HUB_TABS, OVERFLOW_TABS } from "./constants/video-hub.constant";
import { FilterMenu, MobileToggles, MoreTabButton } from "./hub-client";
import type { HubSeriesFacet } from "./hub-model";
import { hubHref, type HubQuery } from "./hub-query";
import { HubTab } from "./enums/HubTab.enum";
import { HubKind } from "./enums/HubKind.enum";

/** Cỡ icon trên thanh công cụ. */
const ICON_SIZE = 18;

/** Đầu vào phần đầu trang. */
interface HeaderProps {
  /** Bộ lọc đang dùng. */
  query: HubQuery;
  /** Câu tóm tắt. */
  summary: string;
  /** Truyện có video. */
  series: HubSeriesFacet[];
  /** Số ghi trên tab. */
  counts: Record<HubTab, number>;
}

/**
 * @param props - nhãn, địa chỉ và đang chọn
 * @returns một lựa chọn trong bộ lọc
 */
function Option({ href, isOn, children }: { href: string; isOn: boolean; children: React.ReactNode }) {
  return <Link href={href} scroll={false} className="vh-opt" aria-current={isOn ? "true" : undefined}>{children}</Link>;
}

/**
 * Nội dung bộ lọc: loại, truyện đang chạy, truyện đã dừng gập lại, phím tắt.
 * @param props - bộ lọc, truyện và số trên tab
 * @returns các nhóm lựa chọn
 */
function FilterBody({ query, series, counts }: Omit<HeaderProps, "summary">) {
  const running = series.filter((entry) => !entry.isStopped);
  const stopped = series.filter((entry) => entry.isStopped);
  const seriesOption = (entry: HubSeriesFacet) => (
    <Option key={entry.id} href={hubHref(query, { seriesId: entry.id })} isOn={entry.id === query.seriesId}>{entry.title} {entry.count}</Option>
  );
  const overflow = HUB_TABS.filter((tab) => OVERFLOW_TABS.includes(tab.id));

  return (
    <>
      <div className="vh-popgroup vh-mobile">
        <p>Trạng thái khác</p>
        <div>{overflow.map((tab) => <Option key={tab.id} href={hubHref(query, { tab: tab.id, isBoard: false })} isOn={query.tab === tab.id}>{tab.label} {counts[tab.id]}</Option>)}</div>
      </div>
      <div className="vh-popgroup">
        <p>Loại</p>
        <div>{HUB_KINDS.map((kind) => <Option key={kind.id} href={hubHref(query, { kind: kind.id })} isOn={kind.id === query.kind}>{kind.label}</Option>)}</div>
      </div>
      <div className="vh-popgroup">
        <p>Truyện đang chạy</p>
        <div>
          <Option href={hubHref(query, { seriesId: null })} isOn={query.seriesId === null}>Mọi truyện</Option>
          {running.map(seriesOption)}
        </div>
      </div>
      {stopped.length > 0 && (
        <details className="vh-popgroup" open={stopped.some((entry) => entry.id === query.seriesId)}>
          <summary>Truyện đã dừng ({stopped.length})</summary>
          <div>{stopped.map(seriesOption)}</div>
        </details>
      )}
      <p className="vh-keys">Phím tắt: J/K chuyển video, X chọn, A duyệt, R trả về, Enter mở tiến trình, Esc bỏ chọn.</p>
    </>
  );
}

/**
 * Tiêu đề trang, câu tóm tắt và thanh công cụ.
 * @param props - bộ lọc, câu tóm tắt, truyện, số trên tab
 * @returns phần đầu trang
 */
export function HubHeader({ query, summary, series, counts }: HeaderProps) {
  const activeFilters = [query.kind !== HubKind.All, query.seriesId !== null].filter(Boolean).length;

  return (
    <header className="vh-head">
      <div className="vh-title">
        <h1 className="vh-disp">Video</h1>
        <p>{summary}</p>
      </div>
      <div className="vh-tools">
        <div className="vh-search"><VideoSearch /></div>
        <FilterMenu activeCount={activeFilters}><FilterBody query={query} series={series} counts={counts} /></FilterMenu>
        <MobileToggles />
        <Link href="/stories" className="vh-btn vh-new" aria-label="Tạo từ truyện">
          <Plus size={ICON_SIZE} aria-hidden="true" /><span>Tạo từ truyện</span>
        </Link>
        <div className="vh-seg" role="group" aria-label="Kiểu xem">
          <Link href={hubHref(query, { isBoard: false })} aria-current={query.isBoard ? undefined : "true"} title="Danh sách">
            <List size={ICON_SIZE} aria-hidden="true" /><span className="sr-only">Danh sách</span>
          </Link>
          <Link href={hubHref(query, { isBoard: true, tab: HubTab.Todo })} aria-current={query.isBoard ? "true" : undefined} title="Cột theo trạng thái">
            <Columns3 size={ICON_SIZE} aria-hidden="true" /><span className="sr-only">Dạng cột</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

/**
 * Hàng tab trạng thái; trên điện thoại các tab phụ gom vào nút Thêm.
 * @param props - bộ lọc và số trên tab
 * @returns hàng tab
 */
export function HubTabs({ query, counts }: Pick<HeaderProps, "query" | "counts">) {
  const overflowActive = HUB_TABS.find((tab) => tab.id === query.tab && OVERFLOW_TABS.includes(tab.id));

  return (
    <nav className="vh-tabs" aria-label="Lọc theo trạng thái">
      {HUB_TABS.map((tab) => (
        <Link key={tab.id} href={hubHref(query, { tab: tab.id })} scroll={false} data-tab={tab.id}
          data-overflow={OVERFLOW_TABS.includes(tab.id)} aria-current={query.tab === tab.id ? "page" : undefined}>
          {tab.label}{tab.id !== HubTab.Todo && <b>{counts[tab.id]}</b>}
        </Link>
      ))}
      <MoreTabButton label={overflowActive?.label ?? "Thêm"} isActive={Boolean(overflowActive)} />
    </nav>
  );
}
