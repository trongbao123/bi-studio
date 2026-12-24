import { ArrowLeft, ArrowRight, ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { CoverImage } from "@/app/_home/cover-image";
import { pageList } from "@/lib/paging";
import { TONE_COLOR } from "@/lib/studio/constants/metric-tone.constant";
import { CTR_GOOD, CTR_LOW, RETENTION_GOOD, RETENTION_LOW } from "@/lib/studio/metric-tone";
import { GROUP_TABS, GROUP_TITLES } from "./constants/video-hub.constant";
import { HubGroup } from "./enums/HubGroup.enum";
import { HubKind } from "./enums/HubKind.enum";
import { HubTab } from "./enums/HubTab.enum";
import { RowCheck, SelectAll } from "./hub-client";
import { describeListState, type HubItem, type HubList, type HubSection } from "./hub-model";
import { hubHref, type HubQuery, isNarrowedQuery } from "./hub-query";
import type { HubRowModel } from "./hub-row";
import { groupVideoErrors } from "./video-error";

const ICON_SIZE = 18;

/** Đầu vào danh sách video. */
export interface HubListViewProps {
  /** Khối, số trang và số gập. */
  list: HubList;
  /** Video khớp bộ lọc. */
  items: HubItem[];
  /** Chữ và số của từng dòng đang hiện. */
  rows: ReadonlyMap<number, HubRowModel>;
  /** Bộ lọc đang dùng. */
  query: HubQuery;
  /** Video đang mở ở khung chi tiết. */
  active: number | null;
}

const COLUMN_HEADS: Record<HubGroup, readonly string[]> = {
  [HubGroup.Waiting]: ["Vướng gì", "Hẹn đăng"],
  [HubGroup.Running]: ["Tiến độ", "Hẹn đăng"],
  [HubGroup.Ready]: ["Vướng gì", "Hẹn đăng"],
  [HubGroup.Published]: ["Lượt xem", "CTR", "Phút 2"],
  [HubGroup.Failed]: ["Lỗi gì", "Hẹn đăng"],
};

const HIDDEN_NOUNS: Record<HubGroup, string> = {
  [HubGroup.Waiting]: "video chờ bạn",
  [HubGroup.Running]: "video đang dựng",
  [HubGroup.Ready]: "video chờ đăng",
  [HubGroup.Published]: "video đã đăng",
  [HubGroup.Failed]: "video lỗi cũ",
};

function Cells({ group, row }: Readonly<{ group: HubGroup; row: HubRowModel }>) {
  if (group === HubGroup.Published) {
    const { views, ctr, ctrTone, min2, min2Tone } = row.metrics;

    return (
      <>
        <span className="vh-cell vh-big">{views}</span>
        <span className="vh-cell vh-big" style={{ color: TONE_COLOR[ctrTone] }}>{ctr}</span>
        <span className="vh-cell vh-big" style={{ color: TONE_COLOR[min2Tone] }}>{min2}</span>
      </>
    );
  }

  return (
    <>
      {group === HubGroup.Running ? (
        <span className="vh-cell vh-span2">
          <span><b data-tone="run">{row.percent}%</b> <span className="vh-muted">đã dựng</span></span>
          <span className="vh-meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.percent} aria-label="Tiến độ dựng">
            <i style={{ width: `${row.percent}%` }} />
          </span>
        </span>
      ) : (
        <span className="vh-cell vh-span2">
          <span className="vh-tag" data-tone={row.why?.tone}>{row.why?.text}</span>
          {row.sub && <span className="vh-muted vh-reason" title={row.sub}>{row.sub}</span>}
        </span>
      )}
      <span className="vh-cell" data-tone={row.when.isLate ? "bad" : undefined}>{row.when.text}</span>
    </>
  );
}

function RowMeta({ group, row }: Readonly<{ group: HubGroup; row: HubRowModel }>) {
  const { metrics } = row;

  return (
    <span className="vh-meta">
      <span>{row.chapter}</span>
      {row.series && <span className="vh-wide">{row.series}</span>}
      {row.duration && <span className="vh-wide">{row.duration}</span>}
      {row.step && <span className="vh-wide">{row.step}</span>}
      {row.publishedText && <span className="vh-wide">{row.publishedText}</span>}
      {group === HubGroup.Published && (
        <>
          <span className="vh-narrow">{metrics.views} xem</span>
          <span className="vh-narrow" style={{ color: TONE_COLOR[metrics.ctrTone] }}>CTR {metrics.ctr}</span>
          <span className="vh-narrow" style={{ color: TONE_COLOR[metrics.min2Tone] }}>P2 {metrics.min2}</span>
        </>
      )}
      {group === HubGroup.Running && <span className="vh-narrow" data-tone="run">Dựng {row.percent}%</span>}
      {group !== HubGroup.Running && row.why && <span className="vh-narrow" data-tone={row.why.tone}>{row.why.text}</span>}
      {group !== HubGroup.Published && <span className="vh-narrow" data-tone={row.when.isLate ? "bad" : undefined}>{row.when.text}</span>}
    </span>
  );
}

function Row({ group, row, href, isActive }: Readonly<{ group: HubGroup; row: HubRowModel; href: string; isActive: boolean }>) {
  return (
    <li className="vh-grid vh-row" data-video-row={row.id} aria-current={isActive ? "true" : undefined}>
      <RowCheck id={row.id} label={row.title} />
      <CoverImage src={row.thumb.src} text={row.thumb.text} tile={row.thumb.tile} className="vh-thumb" />
      <span className="vh-name">
        <Link href={href} scroll={false} title={row.title}>{row.title}</Link>
        <RowMeta group={group} row={row} />
      </span>
      <Cells group={group} row={row} />
    </li>
  );
}

function More({ href, children }: Readonly<{ href: string; children: React.ReactNode }>) {
  return <Link href={href} scroll={false} className="vh-more"><span>{children}</span><ChevronRight size={ICON_SIZE} aria-hidden="true" /></Link>;
}

function Section({ section, list, rows, query, active }: Readonly<{ section: HubSection } & Omit<HubListViewProps, "items">>) {
  const { group, items, count } = section;
  const heads = COLUMN_HEADS[group];
  const isTodo = query.tab === HubTab.Todo;
  const isPublished = group === HubGroup.Published;
  const hidden = list.hidden[group];
  const showsAllLink = isTodo && isPublished && count > items.length;
  const showsHidden = hidden > 0 && !(isTodo && (isPublished || group === HubGroup.Ready));

  return (
    <section className="vh-sec" aria-label={GROUP_TITLES[group]}>
      <div className="vh-grid vh-colhead">
        <SelectAll ids={items.map((item) => item.video.id)} label={GROUP_TITLES[group]} />
        <h2 className="vh-disp">{GROUP_TITLES[group]}<span>{count}</span></h2>
        {heads.map((head, index) => <span key={head} className={heads.length === 2 && index === 0 ? "vh-span2" : undefined}>{head}</span>)}
      </div>
      <ul>
        {items.map((item) => {
          const row = rows.get(item.video.id);
          const href = hubHref({ query, change: { open: item.video.id, page: list.page, isExpanded: query.isExpanded } });

          return row ? <Row key={row.id} group={group} row={row} href={href} isActive={row.id === active} /> : null;
        })}
      </ul>
      {showsAllLink && <More href={hubHref({ query, change: { tab: HubTab.Published } })}>Xem cả {count} video đã đăng</More>}
      {showsHidden && <More href={hubHref({ query, change: { isExpanded: true } })}>{hidden} {HIDDEN_NOUNS[group]} của truyện đã dừng, đang gập</More>}
      {isPublished && <p className="vh-legend">Xanh: CTR từ {CTR_GOOD}%, phút 2 từ {RETENTION_GOOD}%. Đỏ: CTR dưới {CTR_LOW}%, phút 2 dưới {RETENTION_LOW}%. Vàng: ở giữa.</p>}
    </section>
  );
}

function Overview({ list, query }: Readonly<Pick<HubListViewProps, "list" | "query">>) {
  const ready = list.hidden[HubGroup.Ready];
  const failed = list.totals[HubGroup.Failed];
  const oldFailed = list.hidden[HubGroup.Failed];

  if (!ready && !failed) {
    return null;
  }

  return (
    <section className="vh-sec" aria-label="Chờ đăng và lỗi">
      {ready > 0 && <More href={hubHref({ query, change: { tab: HubTab.Ready, isExpanded: true } })}>{ready} video chờ đăng thuộc truyện đã dừng</More>}
      {failed > 0 && (
        <More href={hubHref({ query, change: { tab: HubTab.Failed } })}>
          <b data-tone="bad">{failed} video lỗi</b>{oldFailed > 0 && `, trong đó ${oldFailed} lỗi cũ của truyện đã dừng`}
        </More>
      )}
    </section>
  );
}

function ErrorBanner({ items, list }: Readonly<Pick<HubListViewProps, "items" | "list">>) {
  const isFolded = list.hidden[HubGroup.Failed] > 0;
  const failed = items.filter((item) => item.group === HubGroup.Failed && !(isFolded && item.isStopped));
  const messages = failed.flatMap((item) => (item.video.error ? [item.video.error] : []));
  const groups = groupVideoErrors(messages);
  if (!groups.length) {
    return null;
  }

  return (
    <ul className="vh-banner" aria-label="Nguyên nhân lỗi thường gặp">
      {groups.map((group) => (
        <li key={group.id}>
          <TriangleAlert size={ICON_SIZE} aria-hidden="true" />
          <span><b>{group.count} video</b> lỗi vì <b>{group.label}</b>. {group.fix}.</span>
        </li>
      ))}
    </ul>
  );
}

function Pager({ list, query }: Readonly<Pick<HubListViewProps, "list" | "query">>) {
  const to = (page: number) => hubHref({ query, change: { page, isExpanded: query.isExpanded } });

  return (
    <nav className="vh-pager" aria-label="Phân trang">
      {list.page > 1 && <Link href={to(list.page - 1)} className="vh-btn" aria-label="Trang trước"><ArrowLeft size={ICON_SIZE} aria-hidden="true" /></Link>}
      {pageList(list.page, list.pages).map((page, index) => (page === null
        ? <span key={`gap${index}`}>…</span>
        : <Link key={page} href={to(page)} className="vh-btn" aria-current={page === list.page ? "page" : undefined}>{page}</Link>))}
      {list.page < list.pages && <Link href={to(list.page + 1)} className="vh-btn" aria-label="Trang sau"><ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>}
    </nav>
  );
}

function EmptyState({ query }: Readonly<Pick<HubListViewProps, "query">>) {
  if (query.search) {
    return (
      <section className="vh-sec vh-void">
        <h2 className="vh-disp">Không thấy video nào cho “{query.search}”</h2>
        <a href={hubHref({ query, change: { search: "" } })} className="vh-btn">Xoá tìm kiếm</a>
      </section>
    );
  }

  if (isNarrowedQuery(query)) {
    return (
      <section className="vh-sec vh-void">
        <h2 className="vh-disp">Bộ lọc này không có video nào</h2>
        <Link href={hubHref({ query, change: { kind: HubKind.All, seriesId: null } })} className="vh-btn">Bỏ lọc</Link>
      </section>
    );
  }

  const isFiltered = query.tab !== HubTab.Todo && query.tab !== HubTab.All;

  return (
    <section className="vh-sec vh-void">
      <h2 className="vh-disp">{isFiltered ? "Mục này đang trống" : "Chưa có video nào"}</h2>
      <Link href={isFiltered ? "/videos?loc=all" : "/stories"} className="vh-btn">{isFiltered ? "Xem tất cả video" : "Mở trang Truyện"}</Link>
    </section>
  );
}

/**
 * Danh sách video theo chặng.
 * @param props - khối, dòng, bộ lọc, video đang mở
 * @returns danh sách, trạng thái rỗng và phân trang
 */
export function HubListView(props: Readonly<HubListViewProps>) {
  const { list, items, query } = props;
  const isTodo = query.tab === HubTab.Todo;
  const { isEmpty, isIdle, foldedGroups } = describeListState({ list, items, tab: query.tab, isNarrowed: isNarrowedQuery(query) });
  const hiddenInTab = foldedGroups.reduce((sum, group) => sum + list.hidden[group], 0);
  const showsFoldedOnly = !isTodo && list.sections.length === 0 && hiddenInTab > 0;

  return (
    <div className="vh-list">
      {query.tab === HubTab.Failed && <ErrorBanner items={items} list={list} />}
      {isIdle && (
        <section className="vh-sec vh-void">
          <h2 className="vh-disp">Không còn gì chờ bạn</h2>
          <p className="vh-muted">Duyệt một chương ở trang Truyện thì video vào hàng dựng ngay.</p>
          <Link href="/stories" className="vh-btn">Mở trang Truyện</Link>
        </section>
      )}
      {list.sections.map((section) => <Section key={section.group} {...props} section={section} />)}
      {isTodo && <Overview list={list} query={query} />}
      {showsFoldedOnly && (
        <section className="vh-sec vh-void">
          <h2 className="vh-disp">Kênh đang chạy không có video nào ở mục này</h2>
          <p className="vh-muted">{hiddenInTab} video còn lại thuộc truyện đã dừng.</p>
          <Link href={hubHref({ query, change: { isExpanded: true } })} className="vh-btn">Mở {hiddenInTab} video đã gập</Link>
        </section>
      )}
      {!showsFoldedOnly && foldedGroups.length > 0 && (
        <section className="vh-sec">
          {foldedGroups.map((group) => <More key={group} href={hubHref({ query, change: { tab: GROUP_TABS[group], isExpanded: true } })}>{list.hidden[group]} {HIDDEN_NOUNS[group]} của truyện đã dừng, đang gập</More>)}
        </section>
      )}
      {isEmpty && <EmptyState query={query} />}
      {list.pages > 1 && <Pager list={list} query={query} />}
    </div>
  );
}
