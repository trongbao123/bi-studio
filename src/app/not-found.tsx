import type { Metadata } from "next";
import Link from "next/link";

/** Tiêu đề tab trình duyệt. */
export const metadata: Metadata = { title: "Không tìm thấy trang" };

/**
 * Trang hiện khi đường dẫn không có thật hoặc dữ liệu đã bị xoá.
 * @returns lời giải thích và lối về trang Hôm nay
 */
export default function NotFound() {
  return (
    <section className="page-wrap-reading grid min-h-[60vh] content-center justify-items-center gap-4 text-center">
      <h1 className="text-3xl font-bold">Không tìm thấy trang</h1>
      <p className="text-base text-muted">Đường dẫn sai, hoặc nội dung này đã bị xoá.</p>
      <Link href="/" className="btn-secondary inline-flex min-h-11 items-center">Về trang Hôm nay</Link>
    </section>
  );
}
