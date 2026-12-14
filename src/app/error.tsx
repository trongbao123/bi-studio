"use client";

import { useRealmOverride } from "@/components/three/use-realm-override";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useRealmOverride("dung-nham");

  return (
    <div className="card glow-ring space-y-3">
      <h1 className="text-xl font-extrabold tracking-tight text-danger">Có lỗi</h1>
      <p className="text-sm">{error.message || "Lỗi không rõ."}</p>
      <button type="button" onClick={reset} className="btn-secondary">
        Thử lại
      </button>
    </div>
  );
}
