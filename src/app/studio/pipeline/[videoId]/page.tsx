import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { loadManualEditorVideo } from "@/lib/crew/edl-draft";
import { normalizeProgress } from "@/lib/flow/progress";

const COLUMNS = ["Cảnh", "Script", "Ảnh", "Video", "Voice", "Edit", "QC"];
const DONE = <span className="text-emerald-400" title="Đã ghi nhận" aria-label="Đã ghi nhận">✓</span>;
const UNKNOWN = <span className="text-zinc-500" title="Chưa có dữ liệu" aria-label="Chưa có dữ liệu">—</span>;

function clipStatus(ok: boolean | undefined) {
  if (ok === undefined) return UNKNOWN;
  if (ok) return DONE;
  return <span title="Clip lỗi" className="text-red-400">Lỗi</span>;
}

/** Mỗi hàng thuộc một lần sản xuất hoặc một bản xuất xác định. */
export default function SceneProductionPage({ params }: PageProps<"/studio/pipeline/[videoId]">) {
  return <Suspense fallback={<p role="status">Đang tải phân cảnh…</p>}><SceneMatrix params={params} /></Suspense>;
}

async function SceneMatrix({ params }: Pick<PageProps<"/studio/pipeline/[videoId]">, "params">) {
  await connection();
  const id = Number((await params).videoId);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const [video, [record]] = await Promise.all([
    loadManualEditorVideo(id),
    db().select({ progress: videos.progress }).from(videos).where(eq(videos.id, id)),
  ]);
  if (!video || !record) notFound();
  const progress = normalizeProgress(record.progress);
  const clips = new Map(progress.i2v?.clips.filter(clip => Number.isInteger(clip?.scene)).map(clip => [clip.scene, clip]));
  const scenes = progress.scenes?.long.filter(scene => Number.isInteger(scene?.i) && scene.i >= 0) ?? [];
  const source = video.source;
  const rows = scenes.map(scene => {
    const clip = clips.get(scene.i);
    return { id: String(scene.i + 1), cells: [typeof scene.text === "string" && scene.text.trim() ? DONE : UNKNOWN,
      typeof scene.file === "string" && scene.file ? DONE : UNKNOWN, clipStatus(clip?.ok), UNKNOWN, UNKNOWN, UNKNOWN] };
  });
  const exportedRows = source?.shots.map(shot => {
    const issue = video.qc?.sourceAssetId === source.assetId && video.qc.issues.find(issue => issue.shotIds?.includes(shot.id));
    const editor = `/studio/edit/${id}?asset=${source.assetId}&shot=${encodeURIComponent(shot.id)}`;
    return { id: shot.id, cells: [UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN,
      <Link key="edit" className="text-cyan-300 hover:underline" href={editor} aria-label={`Mở timeline cảnh ${shot.id}`}>Timeline ↗</Link>,
      issue ? <details><summary className="cursor-pointer text-amber-300">Cần xem</summary>{issue.note}</details> : UNKNOWN] };
  }) ?? [];
  return <section className="space-y-4">
    <Link href="/studio/pipeline" className="text-sm text-muted">← Dây chuyền sản xuất</Link>
    <header><h1 className="text-xl font-semibold">Ma trận phân cảnh</h1><p className="text-sm text-muted">{video.title}</p></header>
    {[{ title: "Tiến trình sản xuất", records: rows }, { title: `Bản dựng #${source?.assetId}`, records: exportedRows }].map(({ title, records }) => {
      if (!records.length) return null;
      return <section key={title} className="overflow-x-auto rounded-lg border border-border"><h2 className="p-3 text-sm font-semibold">{title} · {records.length} cảnh</h2>
        <table className="w-full text-center text-sm"><thead className="bg-white/5 text-muted"><tr>{COLUMNS.map(col => <th key={col} className="px-3 py-2">{col}</th>)}</tr></thead>
          <tbody>{records.map(row => <tr key={row.id} className="border-t border-border"><th className="p-2">{row.id}</th>{row.cells.map((cell, index) => <td key={COLUMNS[index+1]} className="px-2 py-1.5">{cell}</td>)}</tr>)}</tbody>
        </table></section>;
    })}
    {!rows.length && !exportedRows.length && <p>Chưa ghi nhận dữ liệu theo từng cảnh cho bản dựng này.</p>}
    <p className="text-xs text-muted">✓ Đã ghi nhận · — Chưa có dữ liệu theo cảnh</p>
  </section>;
}
