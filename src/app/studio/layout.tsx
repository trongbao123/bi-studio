import { Suspense, type ReactNode } from "react";
import { StudioNavigation } from "@/components/crew/studio-nav";

/** Provide local navigation for Studio pages inside the main app shell. */
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[10.25rem_minmax(0,1fr)] lg:gap-7">
      <aside className="min-w-0 border-b border-white/10 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:border-b-0 lg:border-r lg:pr-3">
        <Suspense fallback={<StudioNavigation pending />}>
          <StudioNavigation />
        </Suspense>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
