import styles from "./shell.module.css";
import { Clapperboard } from "lucide-react";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { StudioNavigation } from "@/components/crew/studio-nav";
import { StudioPauseControl } from "@/components/crew/studio-pause-control";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Provide local navigation for Studio pages inside the main app shell. */
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.workspace}>
      <aside className={styles.sidebar}>
        <div className={styles.identity}><Clapperboard size={19} aria-hidden="true" /> Ma Tôn Studio</div>
        <Suspense fallback={<StudioNavigation pending />}><StudioNavigation /></Suspense>
      </aside>
      <div className={styles.content}>
        <div className={styles.toolbar}>
          <span className={styles.workspaceName}>Studio Command Center</span>
          <Suspense fallback={null}><StudioPauseHeader /></Suspense>
        </div>
        <div className={styles.page}>{children}</div>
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
