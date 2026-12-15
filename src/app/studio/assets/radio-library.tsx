import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { RadioImportStatus, type RadioLibraryClip } from "@/lib/radio-library-types";
import type { RadioScene } from "../../../../pipeline/enums/RadioScene.enum";
import { ClipManagement, PixabaySearch } from "./radio-controls";
import { SCENE_LABELS } from "./radio-scenes";

/** Kích thước biểu tượng mở trang nguồn. */
const EXTERNAL_LINK_SIZE = 14;
/** Đường dẫn tới tab kho nền video. */
const LIBRARY_PATH = "/studio/assets?kind=backgrounds";
/** Kích thước vùng bấm của mỗi bộ lọc. */
const FILTER_STYLE = "inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm";
/** Màu bộ lọc đang chọn. */
const ACTIVE_FILTER = "border-gold/55 bg-gold/10 text-gold";
/** Màu các liên kết tới bối cảnh khác. */
const INACTIVE_FILTER = "border-border text-muted hover:border-gold/40 hover:text-white";

/** Dữ liệu đã lọc để hiển thị trên tab Nền video. */
interface LibraryProps {
  /** Lựa chọn bối cảnh trên URL, để trống khi xem toàn bộ. */
  scene?: RadioScene;
  /** Các clip khớp bối cảnh đang chọn. */
  clips: RadioLibraryClip[];
}

/** Mỗi bối cảnh có liên kết riêng để chia sẻ và quay lại trong lịch sử. */
function SceneFilters({ scene }: Pick<LibraryProps, "scene">) {
  return <nav aria-label="Lọc theo bối cảnh" className="flex flex-wrap gap-1.5">
    {[[undefined, "Tất cả"], ...Object.entries(SCENE_LABELS)].map(([value, label]) => (
      <Link key={label} href={value ? `${LIBRARY_PATH}&scene=${value}` : LIBRARY_PATH} prefetch={false}
        aria-current={value === scene ? "page" : undefined}
        className={`${FILTER_STYLE} ${value === scene ? ACTIVE_FILTER : INACTIVE_FILTER}`}>{label}</Link>
    ))}
  </nav>;
}

/** Danh sách video sử dụng clip trong các bản dựng đã lưu. */
function Usage({ clip }: { clip: RadioLibraryClip }) {
  if (!clip.videos.length) {
    return <p className="text-sm text-muted">{clip.usageCount} lượt dùng</p>;
  }

  return <details className="text-sm">
    <summary className="w-fit cursor-pointer text-gold">{clip.usageCount} lượt dùng · {clip.videos.length} video</summary>
    <ul className="mt-1 space-y-1">{clip.videos.map((video) => (
      <li key={video.id}><Link className="underline decoration-white/25 underline-offset-4 hover:text-gold"
        href={`/videos/${video.id}`}>{video.title}</Link></li>
    ))}</ul>
  </details>;
}

/** Thẻ xem thử và quản lý một clip trong kho. */
function ClipCard({ clip }: { clip: RadioLibraryClip }) {
  return <li className="glass overflow-hidden rounded-2xl">
    <video controls playsInline preload="none" poster={clip.posterUrl} src={clip.previewUrl}
      aria-label={`Phát thử ${SCENE_LABELS[clip.scene]} · Pixabay ${clip.id}`} className="aspect-video w-full bg-black object-cover" />
    <div className="space-y-2.5 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a href={clip.pageUrl} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-1.5 font-medium hover:text-gold hover:underline">
          Pixabay #{clip.id}<ExternalLink size={EXTERNAL_LINK_SIZE} aria-hidden />
        </a>
        <span className="text-sm text-muted">{clip.seconds} giây</span>
      </div>
      {clip.status === RadioImportStatus.Pending && <Chip tone="warn">Đang chờ xử lý</Chip>}
      {clip.status === RadioImportStatus.Failed && <Chip tone="bad">Nhập clip thất bại</Chip>}
      {clip.disabled && <Chip tone="idle">Đã bỏ</Chip>}
      <Usage clip={clip} />
      <ClipManagement id={clip.id} scene={clip.scene} disabled={clip.disabled} status={clip.status} />
    </div>
  </li>;
}

/** Trang nhận danh sách theo bối cảnh đã lọc tại server. */
export function RadioLibrary({ scene, clips }: LibraryProps) {
  return <>
    <PixabaySearch scene={scene} />
    <SceneFilters scene={scene} />
    {!clips.length && <EmptyNote title="Chưa có clip trong bối cảnh này" hint="Tìm trên Pixabay để thêm nền video." />}
    {clips.some((clip) => clip.status === RadioImportStatus.Pending) && (
      <a href={scene ? `${LIBRARY_PATH}&scene=${scene}` : LIBRARY_PATH}
        className="inline-flex min-h-11 items-center text-gold hover:underline">Cập nhật trạng thái</a>
    )}
    {Object.entries(SCENE_LABELS).map(([value, label]) => {
      const group = clips.filter((clip) => clip.scene === value);
      if (!group.length) {
        return null;
      }

      return <section key={value} aria-label={label} className="space-y-3">
        <div className="flex items-baseline gap-2">
          <h2 className="display text-2xl">{label}</h2>
          <span className="text-sm text-muted">{group.length} clip</span>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {group.map((clip) => <ClipCard key={clip.id} clip={clip} />)}
        </ul>
      </section>;
    })}
  </>;
}
