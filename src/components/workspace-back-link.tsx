"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type AnchorHTMLAttributes } from "react";
import { hasWorkspaceBackEntry, observeWorkspaceHistory } from "@/lib/workspace-history";

type WorkspaceBackProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> & { fallbackHref: string };
type BrowserNavigation = { canGoBack: boolean };

function nativeNavigation(): BrowserNavigation | undefined {
  return (window as Window & { navigation?: BrowserNavigation }).navigation;
}

/** Install tab-local provenance before the first internal link is followed in older browsers. */
export function WorkspaceNavigationHistory() {
  useEffect(() => {
    if (!nativeNavigation()) return observeWorkspaceHistory(window.history);
  }, []);
  return null;
}

/** The Navigation API exposes back entries only inside the current origin's contiguous history. */
export function WorkspaceBackLink({ fallbackHref, children, ...props }: WorkspaceBackProps) {
  const router = useRouter();
  return (
    <Link {...props} href={fallbackHref} replace onNavigate={(event) => {
      const canGoBack = nativeNavigation()?.canGoBack ?? hasWorkspaceBackEntry(window.history.state);
      if (!canGoBack) return;
      event.preventDefault();
      router.back();
    }}>
      {children}
    </Link>
  );
}
