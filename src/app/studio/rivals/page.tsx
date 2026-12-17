import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Chip } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { BUTTON_CLASS } from "@/components/ui/field-classes";
import { PageHeader } from "@/components/ui/page-header";
import { RIVAL_COMMENT_REACTION_LABELS } from "@/lib/story/constants/life-rival-comment.constant";
import { RivalCommentReaction } from "@/lib/story/enums/RivalCommentReaction.enum";
import type { RivalCommentsDoc } from "@/lib/story/life-rival-comments";
import { RIVAL_NARRATION_LABELS, RIVAL_NO_OPENING_LABEL, RIVAL_SAMPLE_LABELS, RIVAL_WATCH_URL } from "@/lib/story/constants/life-rival.constant";
import { countWords } from "@/lib/story/life-rival-measure";
import { RivalDateStyle } from "@/lib/story/enums/RivalDateStyle.enum";
import { RIVAL_SAMPLE_ORDER } from "@/lib/story/life-rival-opening";
import { readRivalOverview, type RivalVideoRecord } from "@/lib/story/life-rival-store";
import { summarizeRivals } from "@/lib/story/life-rival-summary";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { undoRivalSamplesAction } from "./actions";

/** Ngôn ngữ hiển thị số và ngày. */
const RIVAL_LOCALE = "vi-VN";

/** Một phần trăm để hiển thị tỉ lệ. */
const PERCENT = 100;

/** Kết quả hoàn tác báo qua `?hoantac=`. */
const UNDO_MESSAGES: Readonly<Record<string, string>> = {
  ok: "Đã hoàn tác mẫu về bản trước.",
  none: "Không còn bản mẫu cũ để hoàn tác.",
  auth: "Cần đăng nhập để hoàn tác.",
};

/** Nhãn kiểu mở của video. */
function openingLabel(video: RivalVideoRecord): string {
  const label = video.openingStyle ? RIVAL_SAMPLE_LABELS[video.openingStyle] : RIVAL_NO_OPENING_LABEL;

  return label;
}

/** Ngày giờ ISO sang dạng đọc theo giờ Việt Nam. */
function formatDate(iso: string): string {
  const text = new Date(iso).toLocaleString(RIVAL_LOCALE, { dateStyle: RivalDateStyle.SHORT, timeStyle: RivalDateStyle.SHORT });

  return text;
}

/** Tỉ lệ phần trăm bình luận có một loại phản ứng. */
function reactionPercent(comments: RivalCommentsDoc, reaction: RivalCommentReaction): number {
  const share = comments.reactions[reaction] / Math.max(comments.total, 1);

  return Math.round(share * PERCENT);
}

/** Các cụm lặp nhiều nhất, nối thành một dòng kèm số lần. */
function phrasesLine(comments: RivalCommentsDoc): string {
  const items = comments.phrases.map(item => `${item.phrase} (${item.count})`);

  return items.join(" · ");
}

/** Trang Studio: video đối thủ đã đo, mẫu đang nạp cho AI và nút hoàn tác. */
export default async function RivalsPage({ searchParams }: PageProps<"/studio/rivals">) {
  await connection();
  if (!(await isStudioAuthorized())) {
    notFound();
  }

  const { hoantac } = await searchParams;
  const message = typeof hoantac === "string" ? UNDO_MESSAGES[hoantac] : undefined;
  const { measure, samples, undoCount, comments } = await readRivalOverview();
  const videos = measure?.videos ?? [];
  const summary = summarizeRivals(videos);

  const percentThird = Math.round(summary.thirdPersonRatio * PERCENT);

  return (
    <div className="page-wrap space-y-4">
      <PageHeader title="Đối thủ" backHref="/studio" />
      <p className="text-base text-muted">Khung truyện của các video đối thủ view cao, đo bằng máy (không AI) và nạp làm mẫu cho AI viết.</p>
      {message && <p role="status" className="glass rounded-2xl p-4 text-base">{message}</p>}
      {!measure && <EmptyNote title="Chưa gom video đối thủ" hint="Chạy scripts/rival-refresh.sh trên máy local để gom và đo." />}
      {measure && (
        <section className="glass grid gap-3 rounded-2xl p-4 text-base sm:grid-cols-4" aria-label="Thống kê tổng">
          <p><span className="block text-sm text-muted">Số video</span>{summary.count}</p>
          <p><span className="block text-sm text-muted">Tỉ lệ ngôi ba</span>{percentThird}%</p>
          <p><span className="block text-sm text-muted">Độ dài trung vị</span>{summary.medianMinutes} phút</p>
          <p><span className="block text-sm text-muted">Kiểu mở phổ biến</span>{summary.commonOpening ? RIVAL_SAMPLE_LABELS[summary.commonOpening] : RIVAL_NO_OPENING_LABEL}</p>
        </section>
      )}
      <section className="glass space-y-3 rounded-2xl p-4" aria-label="Mẫu đang nạp cho AI">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Mẫu đang nạp cho AI</h2>
          {measure && <span className="text-sm text-muted">Gom lần gần nhất: {formatDate(measure.gatheredAt)}</span>}
        </div>
        {!samples && <p className="text-base text-muted">Chưa có mẫu trong khoá life.rival_samples.</p>}
        {samples && (
          <ul className="space-y-2">
            {RIVAL_SAMPLE_ORDER.map((kind, index) => (
              <li key={kind}>
                <details>
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 text-base">
                    <span className="font-semibold">{RIVAL_SAMPLE_LABELS[kind]}</span>
                    <Chip tone="idle">{countWords(samples[index] ?? "")} từ</Chip>
                  </summary>
                  <p className="whitespace-pre-wrap break-words rounded-xl bg-black/30 p-3 text-sm">{samples[index]}</p>
                </details>
              </li>
            ))}
          </ul>
        )}
        <form action={undoRivalSamplesAction}>
          <button disabled={undoCount === 0} className={`btn-secondary ${BUTTON_CLASS}`}>Hoàn tác mẫu{undoCount > 0 ? ` (${undoCount} bản cũ)` : ""}</button>
        </form>
      </section>
      {comments && (
        <section className="glass space-y-3 rounded-2xl p-4" aria-label="Khán giả phản ứng">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Khán giả phản ứng</h2>
            <span className="text-sm text-muted">{comments.total} bình luận từ {comments.videoCount} video · gom {formatDate(comments.gatheredAt)}</span>
          </div>
          <ul className="grid gap-2 sm:grid-cols-4">
            {Object.values(RivalCommentReaction).map(reaction => (
              <li key={reaction} className="rounded-xl bg-black/30 p-3 text-base">
                <span className="block text-sm text-muted">{RIVAL_COMMENT_REACTION_LABELS[reaction]}</span>
                {reactionPercent(comments, reaction)}%
              </li>
            ))}
          </ul>
          {comments.phrases.length > 0 && (
            <p className="text-sm text-muted">Cụm lặp nhiều: {phrasesLine(comments)}</p>
          )}
          <ul className="space-y-2">
            {comments.top.map(comment => (
              <li key={`${comment.videoId}-${comment.text}`} className="rounded-xl bg-black/30 p-3 text-sm">
                <p className="whitespace-pre-wrap break-words">{comment.text}</p>
                <p className="mt-1 text-muted">{comment.likes.toLocaleString(RIVAL_LOCALE)} lượt thích · <a className="text-gold hover:underline" href={`${RIVAL_WATCH_URL}${comment.videoId}`} target="_blank" rel="noreferrer">{comment.title}</a></p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {videos.length > 0 && (
        <section className="glass rounded-2xl p-2" aria-label="Video đối thủ">
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-muted">
                <tr><th className="p-2">Tiêu đề</th><th className="p-2">Kênh</th><th className="p-2">Lượt xem</th><th className="p-2">Phút</th><th className="p-2">Ngôi kể</th><th className="p-2">Kiểu mở</th></tr>
              </thead>
              <tbody>
                {videos.map(video => (
                  <tr key={video.id} className="border-t border-border align-top">
                    <td className="max-w-64 p-2"><a className="inline-flex min-h-11 items-center text-gold hover:underline" href={`${RIVAL_WATCH_URL}${video.id}`} target="_blank" rel="noreferrer">{video.title}</a></td>
                    <td className="p-2">{video.channel}</td>
                    <td className="p-2">{video.views.toLocaleString(RIVAL_LOCALE)}</td>
                    <td className="p-2">{video.minutes}</td>
                    <td className="p-2">{RIVAL_NARRATION_LABELS[video.narration]}</td>
                    <td className="p-2">{openingLabel(video)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
