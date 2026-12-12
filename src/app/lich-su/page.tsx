import { and, asc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { parseId } from "@/lib/params";
import { connection } from "next/server";
import { Suspense } from "react";
import { addHistoryTopicAction, writeHistoryScriptAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { HistoryTabs, historyTabOf, type HistoryTab } from "@/components/history-tabs";
import { Bone } from "@/components/skeletons";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { BUTTON_CLASS, FIELD_CLASS } from "@/components/ui/field-classes";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { db } from "@/db";
import { chapters, series, videos, type Chapter } from "@/db/schema";
import { HISTORY_GENRE, HISTORY_STATUS_LABEL, historyTopicStatus, wikiTitleOf, type HistoryTopicStatus } from "@/lib/story/history";

export const maxDuration = 60;

const STATUS_TONE: Record<HistoryTopicStatus, ChipTone> = {
  "chua-viet": "idle",
  "dang-viet": "run",
  "cho-sua": "bad",
  "co-kich-ban": "warn",
  "co-video": "ok",
};

export default function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<Bone className="h-96 w-full rounded-2xl" />}>
      <HistoryDashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function HistoryDashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const query = await searchParams;
  const tab = historyTabOf(query.tab);
  if (Array.isArray(query.series)) notFound();
  const selectedSeries = query.series === undefined ? undefined : eq(series.id, parseId(query.series));
  const [s] = await db().select().from(series).where(and(eq(series.genre, HISTORY_GENRE), selectedSeries)).orderBy(asc(series.id)).limit(1);
  if (!s && selectedSeries) notFound();
  if (!s) return <NoHistorySeries />;
  const topics = await db().select().from(chapters).where(eq(chapters.seriesId, s.id)).orderBy(asc(chapters.number));
  const withVideo = topics.length
    ? new Set((await db().select({ chapterId: videos.chapterId }).from(videos).where(inArray(videos.chapterId, topics.map((t) => t.id)))).map((v) => v.chapterId))
    : new Set<number>();
  const rows = topics.map((t) => ({ topic: t, status: historyTopicStatus(t, withVideo.has(t.id)) }));

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4">
      <PageHeader title={s.title} backHref="/series" />
      <Section title="Viết kịch bản đề tài kế">
        <p className="text-base text-muted">Lịch sử Việt Nam và thế giới, không hư cấu: kịch bản chỉ dựa vào hồ sơ tư liệu. Viết và soát mất khoảng 15–30 phút trên GitHub Actions.</p>
        <ActionForm action={writeHistoryScriptAction.bind(null, s.id)} submitLabel="Viết kịch bản đề tài kế" pendingLabel="Đang gửi lệnh…" buttonClassName={`${BUTTON_CLASS} w-full sm:w-auto`} />
      </Section>
      <StatusCounts rows={rows} />
      <HistoryTabs current={tab} seriesId={s.id} />
      <TabBody tab={tab} seriesId={s.id} rows={rows} />
    </div>
  );
}

type TopicRow = { topic: Chapter; status: HistoryTopicStatus };

function StatusCounts({ rows }: { rows: TopicRow[] }) {
  const statuses = Object.keys(HISTORY_STATUS_LABEL) as HistoryTopicStatus[];
  return (
    <ul aria-label="Số đề tài theo trạng thái" className="flex flex-wrap gap-2">
      {statuses.map((st) => (
        <li key={st}><Chip tone={STATUS_TONE[st]}><b className="tabular-nums">{rows.filter((r) => r.status === st).length}</b> {HISTORY_STATUS_LABEL[st]}</Chip></li>
      ))}
    </ul>
  );
}

function TabBody({ tab, seriesId, rows }: { tab: HistoryTab; seriesId: number; rows: TopicRow[] }) {
  if (tab === "reels") return <EmptyTab text="Reels (60–90 giây, dọc 9:16) tự cắt từ video dài và đăng 3 cái/ngày lên Page Sử Ký Kể Chuyện. Có sau khi dựng video đầu tiên." />;
  if (tab === "binh-luan") return <EmptyTab text="Bình luận trên Facebook đổ về đây qua webhook; AI trả lời dựa đúng hồ sơ tư liệu của video, bình luận nhạy cảm được giữ lại để bạn xử lý. Có khi Page có video." />;
  if (tab === "so-lieu") return <EmptyTab text="Lượt xem, tương tác của video và Reels trên YouTube + Facebook, so Reel nào ăn view. Có khi đã đăng video." />;
  return <TopicsTab seriesId={seriesId} rows={rows} />;
}

function EmptyTab({ text }: { text: string }) {
  return <EmptyNote title="Chưa có dữ liệu" hint={text} />;
}

function TopicsTab({ seriesId, rows }: { seriesId: number; rows: TopicRow[] }) {
  return (
    <div className="space-y-4">
      {rows.length === 0 && <EmptyNote title="Chưa có đề tài nào" hint="Mở “Thêm đề tài” bên dưới để nhập đề tài đầu tiên." />}
      <ul className="space-y-2">
        {rows.map(({ topic, status }) => {
          const words = topic.content.trim() ? topic.content.trim().split(/\s+/).length : 0;
          return (
            <li key={topic.id} className="glass space-y-2 rounded-2xl p-3">
              <Link href={`/chapters/${topic.id}`} className="flex min-h-11 items-start gap-2 text-base font-semibold leading-snug hover:text-accent-2">
                <span className="shrink-0 tabular-nums text-muted">#{topic.number}</span>
                <span className="line-clamp-2 min-w-0 break-words">{topic.title}</span>
              </Link>
              <p className="truncate text-sm text-muted">Wikipedia: {wikiTitleOf(topic.outline) ?? "chưa có"}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={STATUS_TONE[status]}>{HISTORY_STATUS_LABEL[status]}</Chip>
                {words > 0 && <span className="text-sm tabular-nums text-muted">{words.toLocaleString("vi-VN")} từ</span>}
                {topic.dossier && <span className="text-sm tabular-nums text-muted">{topic.dossier.sources.length} nguồn</span>}
              </div>
            </li>
          );
        })}
      </ul>
      <details className="group glass rounded-2xl">
        <summary className="flex min-h-14 cursor-pointer list-none items-center px-4 text-xl font-bold [&::-webkit-details-marker]:hidden">Thêm đề tài</summary>
        <div className="space-y-3 border-t border-border p-4">
          <p className="text-base text-muted">Nhập tên bài Wikipedia tiếng Anh để gom tư liệu (ví dụ “Battle of Gaugamela”). Đề tài nhạy cảm chính trị sẽ bị từ chối.</p>
          <ActionForm action={addHistoryTopicAction.bind(null, seriesId)} submitLabel="Thêm đề tài" variant="secondary" className="space-y-3" buttonClassName={`${BUTTON_CLASS} w-full sm:w-auto`}>
            <input name="title" placeholder="Tiêu đề tiếng Việt" className={FIELD_CLASS} aria-label="Tiêu đề đề tài" />
            <input name="wiki" placeholder="Bài Wikipedia tiếng Anh" className={FIELD_CLASS} aria-label="Tên bài Wikipedia tiếng Anh" />
          </ActionForm>
        </div>
      </details>
    </div>
  );
}

function NoHistorySeries() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <PageHeader title="Kênh lịch sử" backHref="/series" />
      <EmptyNote title="Chưa có kênh lịch sử" hint="Tạo bộ Sử Ký Kể Chuyện: GitHub, mục Actions, workflow render, Run workflow với lệnh newhistory:lich-su." />
    </div>
  );
}
