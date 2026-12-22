import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListChecks } from "lucide-react";
import { TeamTabs } from "@/components/crew/team-tabs";
import { ActivityPanel, AttentionPanel, HelperRoles, QuotaPanel, QueuePanel, TeamFilterBar, TeamGrid, TeamKpis, parseTeamFilter } from "@/components/crew/team-board";
import { StateBlock } from "@/components/crew/team-parts";
import { buildTeamView } from "@/lib/crew/team-model";
import { loadTeamData } from "@/lib/crew/team-query";

/** Tiêu đề tab trình duyệt. */
export const metadata: Metadata = { title: "Đội AI" };

/**
 * Lưới Đội AI: chín vai chính, vai phụ trợ, việc cần xử lý, hạn mức và hàng chờ.
 * @param props - tham số trang Next
 * @param props.searchParams - bộ lọc `?f=`
 * @returns trang Đội AI
 */
export default function TeamPage({ searchParams }: PageProps<"/studio/ai/team">) {
  return (
    <section className="ag-page">
      <TeamTabs />
      <header className="ag-pagehead">
        <div className="ag-hello">
          <h1 className="ag-t1">Đội AI</h1>
          <p className="ag-t3 ag-mute">Mỗi vai chính một thẻ: ai đang làm, dùng model nào, điểm 7 ngày so với ngưỡng đạt.</p>
        </div>
        <div className="ag-tools">
          <Link href="/studio/ai" className="ag-ghostbtn"><ListChecks className="ag-i" aria-hidden="true" />Chuỗi AI 31 việc</Link>
        </div>
      </header>
      <Suspense fallback={<StateBlock title="Đang tải Đội AI…">Đang đọc trạng thái từng vai.</StateBlock>}>
        <TeamBody searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

/**
 * Phần có dữ liệu của trang: đọc DB trong Suspense để khung trang hiện ngay.
 * @param props - tham số trang Next
 * @param props.searchParams - bộ lọc `?f=`
 * @returns nội dung trang hoặc trạng thái lỗi
 */
async function TeamBody({ searchParams }: Pick<PageProps<"/studio/ai/team">, "searchParams">) {
  await connection();

  const filter = parseTeamFilter((await searchParams).f);
  const now = new Date();
  const data = await loadTeamData(now).catch((error: unknown) => {
    console.warn("Không đọc được Đội AI:", error);

    return null;
  });
  if (data === null) return <StateBlock title="Không đọc được dữ liệu Đội AI" alert>Kiểm tra kết nối cơ sở dữ liệu rồi tải lại trang. Chuỗi AI từng việc vẫn sửa được ở trang Chuỗi AI.</StateBlock>;

  const view = buildTeamView(data.facts);

  return (
    <div className="ag-grid">
      <div className="ag-main">
        <TeamKpis kpi={view.kpi} />
        <TeamFilterBar filter={filter} counts={view.filterCounts} />
        <TeamGrid cards={view.cards} filter={filter} now={now} />
        <HelperRoles helpers={view.helpers} />
      </div>
      <aside className="ag-rail">
        <AttentionPanel items={view.attention} />
        <QuotaPanel rows={data.quotas} />
        <QueuePanel queue={data.queue} blockedVideos={data.blockedVideos} />
        <ActivityPanel activity={data.activity} />
      </aside>
    </div>
  );
}
