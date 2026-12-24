import Link from "next/link";
import { CoverImage } from "@/app/_home/cover-image";
import { BOARD_COLUMN_SIZE, BOARD_COLUMNS, GROUP_TABS } from "./constants/video-hub.constant";
import { RowCheck } from "./hub-client";
import type { HubItem } from "./hub-model";
import { hubHref, type HubQuery } from "./hub-query";
import { chapterLabel, hubThumb, hubTitle } from "./hub-row";

/** Đầu vào dạng cột. */
interface BoardProps {
  /** Video khớp bộ lọc. */
  items: HubItem[];
  /** Bộ lọc đang dùng. */
  query: HubQuery;
}

/**
 * @param items - video khớp bộ lọc
 * @param query - bộ lọc
 * @returns các cột: thẻ hiện, tổng số, số đang gập
 */
export function boardColumns(items: HubItem[], query: HubQuery) {
  const canFold = !query.search && query.seriesId === null;

  const toColumn = ({ group, label }: (typeof BOARD_COLUMNS)[number]) => {
    const inColumn = items.filter((item) => item.group === group);
    const running = inColumn.filter((item) => !canFold || !item.isStopped);
    const cards = running.slice(0, BOARD_COLUMN_SIZE);

    return { group, label, cards, total: inColumn.length, folded: inColumn.length - running.length };
  };

  return BOARD_COLUMNS.map(toColumn);
}

/**
 * Dạng cột theo trạng thái.
 * @param props - video và bộ lọc
 * @returns năm cột
 */
export function HubBoard({ items, query }: BoardProps) {
  return (
    <div className="vh-board">
      {boardColumns(items, query).map(({ group, label, cards, total, folded }) => {
        const tabHref = hubHref(query, { isBoard: false, tab: GROUP_TABS[group] });

        return (
          <section key={group} className="vh-col" aria-label={label}>
            <header className="vh-disp"><span>{label}</span><span>{total}</span></header>
            <ul>
              {cards.map(({ video }) => {
                const thumb = hubThumb(video);
                const title = hubTitle(video);

                return (
                  <li key={video.id} className="vh-card">
                    <CoverImage src={thumb.src} text={thumb.text} tile={thumb.tile} className="vh-thumb" />
                    <Link href={hubHref(query, { isBoard: false, tab: GROUP_TABS[group], open: video.id })} title={title}>{title}</Link>
                    <span className="vh-cardfoot"><RowCheck id={video.id} label={title} />{chapterLabel(video)}</span>
                  </li>
                );
              })}
              {!total && <li className="vh-muted">Trống</li>}
              {folded > 0 && <li className="vh-muted">{folded} video của truyện đã dừng, đang gập.</li>}
            </ul>
            {total > cards.length && <Link href={hubHref(query, { isBoard: false, tab: GROUP_TABS[group], isExpanded: folded > 0 })} className="vh-colall">Xem cả {total} video</Link>}
            {!total && <Link href={tabHref} className="sr-only">Mở tab {label}</Link>}
          </section>
        );
      })}
    </div>
  );
}
