import Link from "next/link";
import { notFound } from "next/navigation";
import { FlowStudio } from "@/components/flow/flow-studio";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { loadFlowPage } from "@/lib/flow/data";
import { reviewScores } from "@/lib/home-queries";
import { scriptScoreVerdict } from "@/lib/chapter-doctor";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { videoEditorHref } from "@/lib/studio/editor-href";
import type { VideoDetail } from "./load-video-detail";
import { describeStageStrip } from "./video-detail";
import { VideoHeader } from "./video-header";
import { StageStrip, VideoTabs } from "./video-tabs";

/** Chiều cao khung sơ đồ dây chuyền khi nằm trong tab. */
const FLOW_FRAME_CLASS = "h-[calc(100dvh-120px)] min-h-[640px] overflow-hidden rounded-2xl border border-[var(--border-strong,rgba(148,163,255,.24))] bg-[#07080d]";

/**
 * Nhật ký lỗi gốc của video và của lần đăng, nguyên văn.
 * @param props - hai chuỗi lỗi
 * @returns khối nhật ký, null khi không có lỗi
 */
function RawErrorLog({ error, uploadError }: { error: string | null; uploadError: string | null }) {
  const entries = [["Lỗi khi dựng", error], ["Lỗi khi đăng YouTube", uploadError]].filter(([, text]) => Boolean(text));
  if (entries.length === 0) {
    return null;
  }

  return (
    <section aria-label="Nhật ký lỗi gốc" className="space-y-3 rounded-2xl border border-[var(--border-strong,rgba(148,163,255,.24))] bg-[var(--panel,#12141f)] p-5">
      <h2 className="text-base font-bold">Nhật ký lỗi gốc</h2>
      {entries.map(([label, text]) => (
        <div key={label} className="space-y-1">
          <p className="text-sm text-[#a9a8bd]">{label}</p>
          <pre className="whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3 text-sm">{text}</pre>
        </div>
      ))}
    </section>
  );
}

/**
 * Tab Nâng cao: dây chuyền, lối mở trình dựng, nhật ký lỗi gốc.
 * @param props - dữ liệu đã gom của video
 * @returns trang
 */
export async function VideoAdvanced({ detail }: { detail: VideoDetail }) {
  const { panel, flow, now } = detail;
  const { card } = panel;
  const [page, scores, thresholds] = await Promise.all([loadFlowPage(card.id), reviewScores([card.id]), loadQcThresholds()]);
  if (!page) {
    notFound();
  }

  const doctor = scores.get(card.id)?.doctor ?? null;
  const videoScores = { qc: scores.get(card.id)?.qc ?? null, doctor, qcPass: thresholds.pass, doctorVerdict: doctor === null ? null : scriptScoreVerdict(doctor, page.data.series.narratorKind) };

  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-6 px-4 py-6 lg:px-8">
      <VideoHeader card={card} now={now} />
      <StageStrip steps={describeStageStrip(flow)} isBlocked={flow.state === StageState.Blocked} />
      <VideoTabs videoId={card.id} active="advanced" />
      <div className="flex flex-wrap items-center gap-4">
        <Link href={videoEditorHref({ videoId: card.id, life: panel.life })} className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border-strong,rgba(148,163,255,.24))] px-4 text-base font-semibold hover:bg-white/5">
          Mở trình dựng
        </Link>
        <Link href={`/videos/${card.id}?tab=crew`} className="text-sm text-[#a9a8bd] underline underline-offset-4">Xem đoàn phim AI đã làm gì</Link>
      </div>
      <div className={`flow-dark text-foreground ${FLOW_FRAME_CLASS}`}>
        <FlowStudio radioEditor={page.radioEditor} data={page.data} layout={page.layout} layoutH={page.layoutH} subLayout={page.subLayout} subLayoutH={page.subLayoutH} scores={videoScores} longAssetId={page.longAssetId} />
      </div>
      <RawErrorLog error={card.error} uploadError={panel.uploadError} />
    </div>
  );
}
