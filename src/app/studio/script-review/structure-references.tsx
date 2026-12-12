import { getLifeReference } from "@/lib/story/life-reference";

import { referenceFrequencies } from "@/lib/story/life-reference-lesson";

const SECONDS_PER_MINUTE = 60;

/** Bản học và các video trong cùng lần phân tích đã lưu. */
export async function StructureReferences() {
  const reference = await getLifeReference();
  const frequencies = reference?.version === 2 ? referenceFrequencies(reference.videos.map(video => video.analysis)) : [];
  return <details className="rounded-xl border border-border p-4 text-sm">
    <summary className="cursor-pointer font-semibold text-gold">Tham khảo cấu trúc</summary>
    {reference ? <>
      <p className="my-3 whitespace-pre-line">{reference.lesson}</p>
      {frequencies.length > 0 && <table className="mb-4 w-full text-left">
        <caption className="text-left font-semibold">Tần suất trong {reference.videos.length} truyện audio</caption>
        <thead><tr><th>Danh mục</th><th>Phân loại</th><th>Số video</th></tr></thead>
        <tbody>{frequencies.map(row => <tr key={row.category + row.label} className="border-t border-border">
          <td>{row.category}</td><td>{row.label}</td><td className="tabular-nums">{row.count}/{reference.videos.length}</td>
        </tr>)}</tbody>
      </table>}
      <div className="overflow-x-auto"><table className="w-full text-left">
        <caption className="sr-only">Video dùng để rút ra bản học cấu trúc</caption>
        <thead><tr><th>Video</th><th>Kênh</th><th>Lượt xem</th><th>Thời lượng</th></tr></thead>
        <tbody>{reference.videos.map(video => <tr key={video.id} className="border-t border-border">
          <td className="py-2 pr-3"><a className="text-gold hover:underline" href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`}>{video.title}</a></td>
          <td className="pr-3">{video.channel}</td>
          <td className="pr-3 tabular-nums">{video.views.toLocaleString("vi-VN")}</td>
          <td className="whitespace-nowrap">{Math.floor(video.durationSeconds / SECONDS_PER_MINUTE)} phút</td>
        </tr>)}</tbody>
      </table></div>
    </> : <p className="mt-3 text-muted">Chưa có video tham khảo.</p>}
  </details>;
}
