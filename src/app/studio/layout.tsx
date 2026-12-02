import "./shell.css";
import { StudioSidebar } from "@/components/crew/studio-sidebar";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { StudioNavigation } from "@/components/crew/studio-nav";
import { StudioPauseControl } from "@/components/crew/studio-pause-control";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Provide local navigation for Studio pages inside the main app shell. */
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <div className="studio-shell-workspace">
      <StudioSidebar pause={<Suspense fallback={null}><StudioPauseHeader /></Suspense>}>
        <Suspense fallback={<StudioNavigation pending />}><StudioNavigation /></Suspense>
      </StudioSidebar>
      <div className="studio-shell-content">
        <div className="studio-shell-page">{children}</div>
      </div>
    </div>
  );
}


async function StudioPauseHeader() {
  await connection();
  if (!(await isStudioAuthorized())) return null;

  const paused = await studioAiPaused().catch(() => null);
  if (paused === null) {
    return <p role="status" className="text-xs text-muted">Không đọc được trạng thái điều phối AI. Hãy tải lại trang.</p>;
  }

  return <StudioPauseControl paused={paused} />;
}
