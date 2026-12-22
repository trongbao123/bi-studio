import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Wallet } from "lucide-react";
import { ErrorTable, SourceCards, TraceCharts, TraceKpis, TraceToolbar } from "@/components/crew/trace-board";
import { StateBlock } from "@/components/crew/team-parts";
import { TeamTabs } from "@/components/crew/team-tabs";
import { parseTraceParams } from "@/lib/ai/trace-params";
import { loadTraceData } from "@/lib/ai/trace-query";
import { buildTraceView } from "@/lib/ai/trace-view";

/** Tiêu đề tab trình duyệt. */
export const metadata: Metadata = { title: "Theo dõi AI" };

/**
 * Theo dõi AI: lượt gọi, độ trễ, tỉ lệ thành công, lỗi và hạn mức của từng nguồn, từ nhật ký từng lượt gọi.
 * @param props - tham số trang Next
 * @param props.searchParams - bộ lọc cửa sổ, vai, nguồn, nguyên nhân
 * @returns trang Theo dõi AI
 */
export default function TracePage({ searchParams }: PageProps<"/studio/ai/trace">) {
  return (
    <section className="ag-page">
      <TeamTabs />
      <header className="ag-pagehead">
        <div className="ag-hello">
          <h1 className="ag-t1">Theo dõi AI</h1>
          <p className="ag-t3 ag-mute">Lượt gọi, độ trễ, lỗi và hạn mức của từng nguồn. Chỗ nào chưa đo được hiện — kèm lý do.</p>
        </div>
        <div className="ag-tools">
          <Link href="/usage" className="ag-ghostbtn"><Wallet className="ag-i" aria-hidden="true" />Chi phí và hạn mức</Link>
        </div>
      </header>
      <Suspense fallback={<StateBlock title="Đang tải Theo dõi AI…">Đang đọc nhật ký lượt gọi.</StateBlock>}>
        <TraceBody searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

/**
 * Phần có dữ liệu: đọc DB trong Suspense để khung trang hiện ngay.
 * @param props - tham số trang Next
 * @param props.searchParams - bộ lọc từ URL
 * @returns nội dung trang
 */
async function TraceBody({ searchParams }: Pick<PageProps<"/studio/ai/trace">, "searchParams">) {
  await connection();

  const params = parseTraceParams(await searchParams);
  const traceData = await loadTraceData(params.range);
  const view = buildTraceView({ calls: traceData.log.calls, usage: traceData.usage, quotas: traceData.quotas, params, now: new Date(), logOk: traceData.log.ok, logStartedAt: traceData.log.startedAt });

  return (
    <div className="ag-page">
      <TraceToolbar params={params} view={view} />
      {!traceData.log.ok ? <StateBlock title="Chưa đọc được nhật ký lượt gọi AI" alert>Kiểm tra kết nối cơ sở dữ liệu. Chưa chạy migration 0028_ai_call_log thì bảng này cũng chưa có.</StateBlock> : null}
      {traceData.log.ok && view.totals.calls === 0 ? <StateBlock title="Chưa có lượt gọi trong khoảng này">Nhật ký ghi từ khi bật theo dõi; số liệu sẽ hiện sau lần chạy kế tiếp.</StateBlock> : null}
      <TraceKpis view={view} />
      <SourceCards view={view} params={params} />
      <TraceCharts view={view} params={params} />
      <ErrorTable view={view} params={params} logOk={traceData.log.ok} />
    </div>
  );
}
