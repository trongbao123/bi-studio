"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AnchorHTMLAttributes } from "react";

type WorkspaceBackProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> & { fallbackHref: string };
type BrowserNavigation = { canGoBack: boolean };

/** The Navigation API exposes back entries only inside the current origin's contiguous history. */
export function WorkspaceBackLink({ fallbackHref, children, ...props }: WorkspaceBackProps) {
  const router = useRouter();
  return (
    <Link {...props} href={fallbackHref} replace onNavigate={(event) => {
      const navigation = (window as Window & { navigation?: BrowserNavigation }).navigation;
      if (!navigation?.canGoBack) return;
      event.preventDefault();
      router.back();
    }}>
      {children}
    </Link>
  );
}
