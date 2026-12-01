import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand-mark";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Đăng nhập" };

/** Trang đăng nhập phủ toàn màn hình (che menu của app — khách chưa đăng nhập không cần thấy). */
export default function LoginPage() {
  const needUser = Boolean(process.env.ADMIN_USER);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-transparent">
      <main className="relative mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-16">
        <div className="mb-9 flex flex-col items-center text-center">
          <BrandMark size={64} />
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight">Bi-Studio</h1>
          <p className="mt-1.5 text-sm text-muted">studio video tự động</p>
        </div>
        <Suspense fallback={<LoginForm needUser={needUser} next="/" />}>
          <LoginForm needUser={needUser} />
        </Suspense>
        <p className="mt-8 text-center text-xs text-muted">Ghi nhớ đăng nhập 30 ngày trên trình duyệt này.</p>
      </main>
    </div>
  );
}
