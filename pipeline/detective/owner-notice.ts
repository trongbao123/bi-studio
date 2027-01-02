import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { NoticeKind } from "./NoticeKind.enum";

const SEND_LIMIT_MS = 10_000;

/** Nội dung một tin báo. */
export interface OwnerNotice {
  /** Loại tin. */
  kind: NoticeKind;
  /** Mã video để gắn đường dẫn. */
  videoId: number;
  /** Tiêu đề tập, chưa thoát HTML. */
  title: string;
}

const NOTICE_WORDING: Record<NoticeKind, string> = {
  [NoticeKind.Finished]: "đã dựng xong, chờ bạn duyệt",
  [NoticeKind.Failed]: "dựng hỏng, cần bạn xem",
  [NoticeKind.CoverChanged]: "đã đổi bìa",
  [NoticeKind.CoverNeedsOwner]: "bìa vẫn lệch, cần bạn xem",
  [NoticeKind.TitleNeedsOwner]: "tiêu đề bị lượt soát chê, cần bạn xem",
};

/** Báo cho chủ kênh; lỗi gửi hoặc gửi quá lâu không làm hỏng bước đang chạy. */
export async function announceOwner({ kind, videoId, title }: OwnerNotice): Promise<void> {
  const text = `Tập ${escapeHtml(title)} ${NOTICE_WORDING[kind]}\n${WEB_URL}/videos/${videoId}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, SEND_LIMIT_MS);
  });

  try {
    await Promise.race([notify(text), expired]);
  } catch (error) {
    const failureName = error instanceof Error ? error.name : typeof error;
    console.error("Không gửi được tin báo", videoId, failureName);
  } finally {
    clearTimeout(timer);
  }
}
