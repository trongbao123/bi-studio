import Link from "next/link";

/** Trang Kênh, đích của nút Tải lại. */
const ANALYTICS_HREF = "/studio/analytics";

/** Chữ hiện khi đang tải. */
const LOADING_TEXT = "Đang tải số liệu…";

/** Khối xương cùng khung với một thẻ kênh. */
const CARD_SKELETON_CLASS = "h-96 animate-pulse rounded-[14px] border border-border bg-panel";

/** Khối xương cùng khung với bảng video. */
const TABLE_SKELETON_CLASS = "h-80 animate-pulse rounded-[14px] border border-border bg-panel";

/**
 * Khung xương khi đang tải: cùng khung hai thẻ và bảng, chiều cao cố định nên bố cục không nhảy.
 * @returns khung xương có chữ báo đang tải
 */
export function ChannelPageSkeleton() {
  return (
    <div role="status" className="space-y-4">
      <p className="text-base text-muted">{LOADING_TEXT}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={CARD_SKELETON_CLASS} />
        <div className={CARD_SKELETON_CLASS} />
      </div>
      <div className={TABLE_SKELETON_CLASS} />
    </div>
  );
}

/**
 * Thẻ lỗi khi không mở được trang: một câu và đúng một nút tải lại; chuỗi lỗi gốc chỉ vào log.
 * @returns thẻ lỗi
 */
export function ChannelPageError() {
  return (
    <section aria-label="Lỗi tải trang Kênh" role="alert" className="rounded-[14px] border border-border bg-panel p-8 text-center">
      <h2 className="text-[26px] font-bold">Chưa mở được trang Kênh</h2>
      <p className="mt-2 text-base text-muted">Có thể mạng đang chập chờn. Thử tải lại, số liệu sẽ hiện nếu kết nối ổn.</p>
      <Link href={ANALYTICS_HREF} prefetch={false} className="btn-solid mt-5">Tải lại</Link>
    </section>
  );
}
