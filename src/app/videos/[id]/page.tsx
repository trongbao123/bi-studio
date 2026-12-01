import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FlowSkeleton } from "@/components/skeletons";
import { FlowStudio } from "@/components/flow/flow-studio";
import { loadFlowPage } from "@/lib/flow/data";
import { parseId } from "@/lib/params";

export default function VideoFlowPage({ params }: PageProps<"/videos/[id]">) {
  return (
    // Phủ toàn màn hình (che cả menu site) — màn flow có thanh trên riêng, giống app n8n.
    <div className="flow-dark fixed inset-0 z-30 bg-[#07080d] [background-image:radial-gradient(ellipse_70%_50%_at_15%_0%,rgba(124,92,255,.16),transparent_70%),radial-gradient(ellipse_60%_45%_at_90%_100%,rgba(34,211,238,.1),transparent_70%)] text-foreground">
      <Suspense fallback={<FlowSkeleton />}>
        <VideoFlow params={params} />
      </Suspense>
    </div>
  );
}

async function VideoFlow({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const id = parseId((await params).id);
  const page = await loadFlowPage(id);
  if (!page) notFound();
  return <FlowStudio data={page.data} layout={page.layout} layoutH={page.layoutH} subLayout={page.subLayout} subLayoutH={page.subLayoutH} />;
}
