import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader } from "@/components/ui/page-header";
import { WebWriteEventKind } from "@/lib/story/enums/WebWriteEventKind.enum";
import { loadWebWriterBoard, type ActiveWebWrite, type WebWriteChapterRef, type WebWriterBoard } from "@/lib/story/web-writer-board";
import type { WebWriteEvent } from "@/lib/story/web-writer-log";
import { WebWriterAutoRefresh } from "./auto-refresh";

/** Khung thẻ chuẩn Studio. */
const PANEL = "glass rounded-2xl p-4";

/** Tên web AI theo mã extension gửi. */
const SITE_LABELS: Record<string, string> = { gemini: "Gemini", chatgpt: "ChatGPT" };

/** Lời mô tả từng loại sự kiện trên nhật ký. */
const EVENT_LABELS: Record<WebWriteEventKind, string> = {
  [WebWriteEventKind.Claimed]: "Nhận chương để viết",
  [WebWriteEventKind.PartAccepted]: "Nhận hồi",
  [WebWriteEventKind.PartRejected]: "Bỏ hồi",
  [WebWriteEventKind.SiteFailed]: "Web hỏng, chuyển web khác",
  [WebWriteEventKind.Finished]: "Viết xong, chờ duyệt",
  [WebWriteEventKind.OpeningRewrite]: "Yêu cầu viết lại đoạn mở",
  [WebWriteEventKind.OpeningKept]: "Đoạn mở còn quay ngược",
};

/** Màu chấm của từng loại sự kiện. */
const EVENT_DOTS: Record<WebWriteEventKind, string> = {
  [WebWriteEventKind.Claimed]: "bg-white/50",
  [WebWriteEventKind.PartAccepted]: "bg-cyan-400",
  [WebWriteEventKind.PartRejected]: "bg-amber-300",
  [WebWriteEventKind.SiteFailed]: "bg-red-400",
  [WebWriteEventKind.Finished]: "bg-emerald-400",
  [WebWriteEventKind.OpeningRewrite]: "bg-amber-300",
  [WebWriteEventKind.OpeningKept]: "bg-red-400",
};

/** Ngôn ngữ định dạng số và giờ. */
const LOCALE = "vi-VN";

/** Kiểu hiện hai chữ số cho giờ, phút, ngày, tháng. */
const TWO_DIGIT = "2-digit";

/** Định dạng giờ:phút ngày/tháng theo giờ Việt Nam. */
const TIME_FORMAT = new Intl.DateTimeFormat(LOCALE, { hour: TWO_DIGIT, minute: TWO_DIGIT, day: TWO_DIGIT, month: TWO_DIGIT, timeZone: "Asia/Ho_Chi_Minh" });

/** Định dạng số từ. */
const NUMBER_FORMAT = new Intl.NumberFormat(LOCALE);

/** Đổi tỉ lệ 0..1 sang phần trăm. */
const PERCENT = 100;

/**
 * Đường dẫn trang chương.
 * @param chapterId - chương
 * @returns URL trang chương
 */
function chapterHref(chapterId: number): string {
  return `/chapters/${chapterId}`;
}

/**
 * Tên web AI để hiển thị.
 * @param site - mã web
 * @returns tên hiển thị, "web" khi chưa biết
 */
function siteLabel(site: string | undefined): string {
  return SITE_LABELS[site ?? ""] ?? "web";
}

/**
 * Thẻ một lượt viết đang chạy: chương, web, hồi, số từ trên mục tiêu, lần cuối nhận hồi.
 * @param props - lượt viết
 * @returns thẻ
 */
function ActiveCard({ write }: { write: ActiveWebWrite }) {
  const percent = Math.round(write.progress * PERCENT);
  const barTone = write.isStalled ? "bg-amber-300" : "bg-cyan-400";
  const lastPart = write.parts > 0 ? `hồi gần nhất ${write.idleMinutes} phút trước` : `đang chờ hồi đầu (${write.idleMinutes} phút)`;

  return (
    <article className={`${PANEL} space-y-3 ${write.isStalled ? "border-amber-300/40" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <Link href={chapterHref(write.chapterId)} className="min-w-0 text-lg font-semibold hover:underline">
          #{write.chapterId} · {write.title || "Chương không tên"}
        </Link>
        <span className="shrink-0 rounded-full bg-white/[.08] px-3 py-1 text-sm">{siteLabel(write.site)} · hồi {Math.max(1, write.parts + 1)}</span>
      </div>
      <div>
        <div className="flex justify-between text-sm text-muted">
          <span>{NUMBER_FORMAT.format(write.words)} / {NUMBER_FORMAT.format(write.target)} từ</span>
          <span>{percent}%</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded bg-white/10"><div className={`h-full ${barTone}`} style={{ width: `${percent}%` }} /></div>
      </div>
      <p className="text-sm text-muted">
        Đã chạy {write.elapsedMinutes} phút · {lastPart} · còn {write.leaseLeftMinutes} phút trước khi chương được giao lại
      </p>
      {write.isStalled && (
        <p className="text-sm text-amber-200">Lâu rồi không có hồi mới — mở cửa sổ web đang thu nhỏ dưới thanh taskbar xem có bị kẹt (đăng nhập, captcha, hết lượt) không.</p>
      )}
    </article>
  );
}

/**
 * Danh sách chương rút gọn có link.
 * @param props - tiêu đề, chương, lời khi rỗng
 * @returns thẻ danh sách
 */
function ChapterList({ title, chapters, empty }: { title: string; chapters: WebWriteChapterRef[]; empty: string }) {
  return (
    <section className={PANEL}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {chapters.length === 0 && <p className="mt-2 text-sm text-muted">{empty}</p>}
      <ul className="mt-2 space-y-1">
        {chapters.map((chapter) => (
          <li key={chapter.id}>
            <Link href={chapterHref(chapter.id)} className="inline-flex min-h-9 items-center text-sm hover:underline">#{chapter.id} · {chapter.title}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Chi tiết một dòng nhật ký: web, hồi, số từ, lỗi.
 * @param event - sự kiện
 * @returns chuỗi chi tiết
 */
function eventDetail(event: WebWriteEvent): string {
  const site = event.site ? siteLabel(event.site) : "";
  const part = event.part ? `hồi ${event.part}` : "";
  const words = event.words ? `${NUMBER_FORMAT.format(event.words)} từ` : "";
  const details = [site, part, words, event.message ?? ""].filter(Boolean);

  return details.join(" · ");
}

/**
 * Nhật ký viết web, mới nhất trước.
 * @param props - bảng theo dõi
 * @returns thẻ nhật ký
 */
function EventLog({ board }: { board: WebWriterBoard }) {
  return (
    <section className={PANEL}>
      <h2 className="text-lg font-semibold">Nhật ký</h2>
      {board.log.length === 0 && <p className="mt-2 text-sm text-muted">Chưa có sự kiện nào.</p>}
      <ol className="mt-2 divide-y divide-white/[.06]">
        {board.log.map((event, index) => (
          <li key={`${event.at}-${index}`} className="flex items-start gap-3 py-2 text-sm">
            <span className={`mt-1.5 size-2 shrink-0 rounded-full ${EVENT_DOTS[event.kind]}`} aria-hidden="true" />
            <span className="w-24 shrink-0 tabular-nums text-muted">{TIME_FORMAT.format(new Date(event.at))}</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{EVENT_LABELS[event.kind]}</span>{" "}
              <Link href={chapterHref(event.chapterId)} className="text-gold hover:underline">#{event.chapterId}{event.title ? ` ${event.title}` : ""}</Link>
              <span className="block text-muted">{eventDetail(event)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StaleWordingNotice({ sources, failure }: Readonly<{ sources: string[]; failure: string | null }>) {
  if (failure) {
    return <p role="alert" className={`${PANEL} border-amber-300/40 text-sm text-amber-200`}>Chưa soi được câu chữ trong kho prompt: {failure}.</p>;
  }

  if (sources.length === 0) {
    return null;
  }

  return (
    <p role="alert" className={`${PANEL} border-amber-300/40 text-sm text-amber-200`}>
      Kho prompt còn câu chữ cũ (độ dài truyện hoặc cách mở quay ngược) mà Studio không tự thay được: {sources.join(", ")}. Sửa trong kho để người viết không nhận hai lời dặn trái nhau.
    </p>
  );
}

/**
 * Nội dung trang: đang viết, hàng chờ, chờ duyệt, nhật ký.
 * @returns nội dung trang
 */
async function WebWriterContent() {
  await connection();
  const board = await loadWebWriterBoard();
  const idleText = board.queueCount > 0
    ? "Không có lượt viết nào đang chạy. Mở Studio trong Chrome có cài extension là nó tự nhận chương kế tiếp."
    : "Không có lượt viết nào đang chạy và không còn chương nào chờ viết.";

  return (
    <div className="page-wrap space-y-4">
      <WebWriterAutoRefresh />
      <PageHeader title="Viết bằng web" backHref="/studio" />
      <p className="text-base text-muted">Extension viết truyện trên Gemini / ChatGPT trong cửa sổ thu nhỏ. Trang tự cập nhật mỗi 10 giây.</p>
      <StaleWordingNotice sources={board.staleWording} failure={board.wordingCheckFailure} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Đang viết</h2>
        {board.active.length === 0 && <p className={`${PANEL} text-sm text-muted`}>{idleText}</p>}
        {board.active.map((write) => <ActiveCard key={write.chapterId} write={write} />)}
      </section>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-3">
        <div className="space-y-3">
          <ChapterList title="Chờ duyệt" chapters={board.awaitingApproval} empty="Chưa có truyện web nào chờ duyệt." />
          <ChapterList title={`Hàng chờ viết (${board.queueCount})`} chapters={board.queue} empty="Không còn chương nào có dàn ý chờ viết." />
        </div>
        <div className="lg:col-span-2"><EventLog board={board} /></div>
      </div>
    </div>
  );
}

/**
 * Theo dõi extension viết truyện bằng web: lượt đang chạy, hàng chờ, truyện chờ duyệt, nhật ký.
 * @returns trang
 */
export default function WebWriterPage() {
  return (
    <Suspense fallback={<PageHeader title="Viết bằng web" backHref="/studio" />}>
      <WebWriterContent />
    </Suspense>
  );
}
