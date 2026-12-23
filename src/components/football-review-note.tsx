import { describeFootballDeadline, type FootballReview } from "@/lib/football/edition-review";

/**
 * Hạn đăng và cảnh báo biên tập của một bản tin.
 * @param props - bản tin đang xem
 * @returns khối thông tin trước khi duyệt
 */
export function FootballReviewNote({ review }: { review: FootballReview }) {
  const tone = review.expired ? "border-danger/40 bg-danger/10" : "border-amber-400/35 bg-amber-500/10";
  const deadline = describeFootballDeadline(review);
  const count = review.warnings.length;
  const hasWarnings = count > 0;
  const heading = hasWarnings ? `${count} cảnh báo biên tập` : "Không có cảnh báo biên tập";

  return (
    <section aria-label="Hạn đăng và cảnh báo biên tập" className={`space-y-1.5 rounded-2xl border px-4 py-3 text-sm text-amber-100 ${tone}`}>
      <p className="text-base font-bold">{deadline}</p>
      <p className="font-semibold">{heading}</p>
      {hasWarnings && (
        <ul className="list-disc space-y-1 pl-5">
          {review.warnings.map((warning) => <li key={warning} className="break-words">{warning}</li>)}
        </ul>
      )}
    </section>
  );
}
