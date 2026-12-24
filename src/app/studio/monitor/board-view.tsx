import Link from "next/link";
import type { ReactNode } from "react";
import { setStudioAiPauseAction } from "@/app/studio/pause-actions";
import { ActionForm } from "@/components/action-form";
import { durationWords, momentWords } from "@/lib/studio/monitor/describe-job";
import type { BrowserPanel, FeedEntry, MonitorBoard, MonitorFault, Verdict } from "@/lib/studio/monitor/monitor.types";
import { FaultFixButton } from "./fault-fix";
import { JobRow } from "./job-row";
import { RefreshButton } from "./refresh-button";

function VerdictActions({ verdict, isIdle }: Readonly<{ verdict: Verdict; isIdle: boolean }>) {
  if (verdict.isPaused) {
    return <ActionForm action={setStudioAiPauseAction.bind(null, false)} submitLabel="Cho AI chạy lại" buttonClassName="mon-btn mon-primary" />;
  }

  if (verdict.needsBrowser) {
    return <><RefreshButton /><Link href="/settings/ai" className="mon-btn">Đổi AI vẽ</Link></>;
  }

  return isIdle ? <Link href="/stories" className="mon-btn">Mở trang Truyện</Link> : null;
}

function VerdictView({ verdict, isIdle }: Readonly<{ verdict: Verdict; isIdle: boolean }>) {
  return (
    <section className="mon-verdict" data-tone={verdict.tone} role="status">
      <div><h2 className="mon-disp">{verdict.headline}</h2><p>{verdict.detail}</p></div>
      <div className="mon-acts"><VerdictActions verdict={verdict} isIdle={isIdle} /></div>
    </section>
  );
}

function Faults({ faults }: Readonly<{ faults: MonitorFault[] }>) {
  if (faults.length === 0) {
    return (
      <section className="mon-sec"><div className="mon-calm"><span className="mon-tag" data-tone="ok">Không có gì hỏng</span><span>Việc đang chờ lượt hoặc chạy lâu không tính là lỗi.</span></div></section>
    );
  }

  return (
    <section className="mon-sec mon-broken" aria-label="Hỏng thật">
      <div className="mon-sech"><h2 className="mon-disp">Hỏng thật<span>{faults.length}</span></h2></div>
      <ul>
        {faults.map((fault) => (
          <li key={fault.videoId} className="mon-fault">
            <div>
              <h3>{fault.title}</h3>
              <p>{fault.why}</p>
              <p className="mon-muted">{fault.videoTitle}</p>
              {fault.detail && <details><summary>Chi tiết cho người sửa máy</summary><p>{fault.detail}</p></details>}
            </div>
            <FaultFixButton fault={fault} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Jobs({ board, now }: Readonly<{ board: MonitorBoard; now: Date }>) {
  const { jobs, jobTotal } = board;
  const rest = jobTotal - jobs.length;

  return (
    <section className="mon-sec" aria-label="Đang làm">
      <div className="mon-sech"><h2 className="mon-disp">Đang làm<span>{jobTotal}</span></h2><Link href="/videos?loc=running">Mở trang Video</Link></div>
      {jobTotal === 0 && <div className="mon-calm"><span>Duyệt một chương ở trang Truyện thì video vào hàng làm ngay.</span></div>}
      {jobTotal > 0 && <div className="mon-job mon-cap" aria-hidden="true"><span className="mon-name">Video</span><span className="mon-strip">Đang ở chặng nào</span><span className="mon-left">Còn bao lâu</span><span className="mon-when">Hẹn đăng</span></div>}
      <ul>{jobs.map((job) => <JobRow key={job.id} job={job} now={now} />)}</ul>
      {rest > 0 && <div className="mon-calm"><span>Còn {rest} video nữa.</span><Link href="/videos?loc=running">Xem thêm ở Video</Link></div>}
    </section>
  );
}

function Quiet({ board }: Readonly<{ board: MonitorBoard }>) {
  const { oldCount, review, held } = board;
  const isEmpty = oldCount + review.count + held.count === 0;
  if (isEmpty) {
    return null;
  }

  return (
    <section className="mon-sec" aria-label="Không tính là hỏng">
      {review.count > 0 && <div className="mon-calm"><b>{review.count} video đã dựng xong</b><span>đang chờ bạn xem rồi duyệt đăng</span><Link href={`/videos?loc=review&v=${review.firstId}`}>Xem và duyệt</Link></div>}
      {held.count > 0 && <div className="mon-calm"><b>{held.count} video đang bị giữ</b><span>cần bạn xem lại kịch bản hoặc bản dựng</span><Link href={`/videos/${held.firstId}`}>Mở video đầu tiên</Link></div>}
      {oldCount > 0 && <div className="mon-calm"><b>{oldCount} video cũ bị dừng</b><span>thuộc truyện đã ngưng hoặc đã có bản mới, không tính là hỏng</span><Link href="/videos?loc=all&cu=1">Xem ở Video</Link></div>}
    </section>
  );
}

function Feed({ feed, now }: Readonly<{ feed: FeedEntry[]; now: Date }>) {
  if (feed.length === 0) {
    return null;
  }

  return (
    <section className="mon-sec" aria-label="Vừa xong">
      <div className="mon-sech"><h2 className="mon-disp">Vừa xong</h2><Link href="/studio/tasks">Toàn bộ lịch sử</Link></div>
      <ul className="mon-feed">{feed.map(({ at, text }) => <li key={`${at.toISOString()}-${text}`}><time dateTime={at.toISOString()}>{momentWords({ at, now })}</time><span>{text}</span></li>)}</ul>
    </section>
  );
}

function browserState({ isPresent, pendingImages, pendingWrites, pendingTexts }: BrowserPanel): { tone: string; text: string } {
  const pending = pendingImages + pendingWrites + pendingTexts;
  const presentText = pending > 0 ? "Đang mở, đang làm việc" : "Đang mở, đang rảnh";
  if (isPresent) {
    return { tone: "ok", text: presentText };
  }

  return pending > 0 ? { tone: "you", text: "Không thấy Chrome" } : { tone: "idle", text: "Chrome đang đóng, chưa cần mở" };
}

function Browser({ browser }: Readonly<{ browser: BrowserPanel }>) {
  const { tone, text } = browserState(browser);
  const { seenMinutes } = browser;
  const seen = seenMinutes === null ? "Chưa ghi nhận lần nào Chrome hỏi việc." : `Hỏi việc lần cuối ${durationWords(seenMinutes)} trước.`;

  return (
    <section className="mon-sec" aria-label="Chrome và ChatGPT">
      <div className="mon-sech"><h2 className="mon-disp">Chrome và ChatGPT</h2><Link href="/studio/web-writer">Nhật ký viết</Link></div>
      <div className="mon-browser"><span className="mon-tag" data-tone={tone}>{text}</span><p>{seen}</p></div>
      <dl className="mon-kv">
        <dt>Truyện chờ viết</dt><dd>{browser.pendingWrites} chương</dd>
        <dt>Ảnh chờ vẽ</dt><dd>{browser.pendingImages} ảnh</dd>
        <dt>Tiêu đề, mô tả chờ làm</dt><dd>{browser.pendingTexts} video</dd>
      </dl>
    </section>
  );
}

/**
 * Nội dung trang Tình trạng: câu kết luận, việc hỏng, việc đang làm, cột Chrome và nguồn AI.
 * @param props - nội dung đã tính, bây giờ và khối nguồn AI
 * @returns nội dung trang
 */
export function BoardView({ board, now, sources }: Readonly<{ board: MonitorBoard; now: Date; sources: ReactNode }>) {
  const { verdict, faults, feed, browser, jobTotal } = board;
  const hasFaults = faults.length > 0;
  const isIdle = jobTotal === 0 && !hasFaults;

  return (
    <>
      <VerdictView verdict={verdict} isIdle={isIdle} />
      <div className="mon-cols">
        <div className="mon-stack">
          {hasFaults && <Faults faults={faults} />}
          <Jobs board={board} now={now} />
          {!hasFaults && <Faults faults={faults} />}
          <Quiet board={board} />
          <Feed feed={feed} now={now} />
        </div>
        <div className="mon-stack"><Browser browser={browser} />{sources}</div>
      </div>
    </>
  );
}
