import { getLifeReference } from "@/lib/story/life-reference";
import { referenceFrequencies } from "@/lib/story/life-reference-lesson";

const SECONDS_PER_MINUTE = 60;

/** Bản học và các video trong cùng lần phân tích đã lưu; thu gọn mặc định, danh sách thẻ thay cho bảng để đọc được trên điện thoại. */
export async function StructureReferences() {
  const reference = await getLifeReference();
  const frequencies = reference?.version === 2 ? referenceFrequencies(reference.videos.map(video => video.analysis)) : [];
  return <details className="glass rounded-2xl p-4 text-base">
    <summary className="flex min-h-11 cursor-pointer items-center text-lg font-bold">Tham khảo cấu trúc</summary>
    {reference ? <div className="space-y-4">
      <p className="mt-2 whitespace-pre-line leading-relaxed">{reference.lesson}</p>
      {frequencies.length > 0 && <div className="space-y-2">
        <h3 className="font-semibold">Tần suất trong {reference.videos.length} truyện audio</h3>
        <ul className="space-y-1.5">{frequencies.map(row => <li key={row.category + row.label} className="flex items-baseline justify-between gap-3 rounded-xl bg-white/[.04] px-3 py-2">
          <span className="min-w-0"><span className="text-sm text-muted">{row.category}</span><span className="block">{row.label}</span></span>
          <span className="shrink-0 tabular-nums text-muted">{row.count}/{reference.videos.length}</span>
        </li>)}</ul>
      </div>}
      <div className="space-y-2">
        <h3 className="font-semibold">Video đã dùng để rút ra bản học</h3>
        <ul className="space-y-1.5">{reference.videos.map(video => <li key={video.id} className="rounded-xl bg-white/[.04] px-3 py-2">
          <a className="line-clamp-2 min-h-11 text-gold hover:underline" href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`}>{video.title}</a>
          <p className="text-sm text-muted">{video.channel} · {video.views.toLocaleString("vi-VN")} lượt xem · {Math.floor(video.durationSeconds / SECONDS_PER_MINUTE)} phút</p>
        </li>)}</ul>
      </div>
    </div> : <p className="mt-3 text-muted">Chưa có video tham khảo. Chạy phân tích kênh mẫu để có bản học cấu trúc.</p>}
  </details>;
}
