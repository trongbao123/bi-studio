import { z } from "zod";
import { rivalPerformance } from "@/lib/story/life-meta-playbook";

/** Các trường yt-dlp cần để so sánh sức bật trong một lần quan sát. */
const observationSchema = z.object({
  id: z.string().regex(/^[\w-]{11}$/),
  channel_id: z.string().min(1),
  upload_date: z.string().regex(/^\d{8}$/),
  view_count: z.number().nonnegative(),
  channel_follower_count: z.number().nonnegative().nullish(),
});

/** Hai ảnh đối thủ trong bảng đối chiếu. */
const COMPARISON_RIVAL_COUNT = 2;

/** Dữ liệu chụp cùng thời điểm cho bảng đối chiếu thumbnail. */
interface RivalComparisonInput {
  /** Metadata trả về cho từng video. */
  observations: readonly unknown[];
  /** ID lấy từ kênh của video nguồn. */
  ownChannelId: string;
  /** Thời điểm thu cả lô. */
  observedAt: string;
}

/** Chỉ xếp hạng khi video gốc có cả số lượt xem và số người đăng ký công khai. */
export function comparisonRivals({ observations, ownChannelId, observedAt }: RivalComparisonInput): string[] {
  const ranked = [];
  for (const raw of observations) {
    const video = observationSchema.parse(raw);
    if (video.channel_id === ownChannelId || video.channel_follower_count == null) {
      continue;
    }

    const uploadedOn = video.upload_date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
    const metrics = rivalPerformance({ views: video.view_count, subscribers: video.channel_follower_count, uploadedOn, observedAt });
    if (metrics.breakoutRatio === null) {
      continue;
    }

    ranked.push({ id: video.id, ratio: metrics.breakoutRatio, velocity: metrics.viewsPerDay });
  }
  ranked.sort((a, b) => b.ratio - a.ratio || b.velocity - a.velocity || a.id.localeCompare(b.id));
  const orderedIds = ranked.map(video => video.id);
  const uniqueIds = new Set(orderedIds);

  return [...uniqueIds].slice(0, COMPARISON_RIVAL_COUNT);
}

/** Metadata và thời điểm lấy số liệu phải cùng xuất phát từ bản chụp của vòng trước. */
const snapshotSchema = z.object({
  observedAt: z.string().datetime(),
  observations: z.array(observationSchema.extend({ title: z.string(), description: z.string() })),
});

/** Bản chụp được đọc từ đĩa và ID kênh lấy từ cấu hình video đang đối chiếu. */
interface PreviewRivalSnapshot {
  /** Nội dung JSON chưa kiểm tra. */
  snapshot: unknown;
  /** Kênh phát hành video nguồn. */
  ownChannelId: string;
}

/** Dùng lại số liệu gốc để hai bảng ảnh so sánh có cùng đối thủ. */
export function readPreviewRivals({ snapshot, ownChannelId }: PreviewRivalSnapshot) {
  const { observations, observedAt } = snapshotSchema.parse(snapshot);
  const rivals = observations.filter(row => row.channel_id !== ownChannelId);
  const best = comparisonRivals({ observations: rivals, ownChannelId, observedAt });

  return { observations: rivals, best };
}
