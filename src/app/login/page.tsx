import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand-mark";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Đăng nhập" };

/** Trang đăng nhập phủ toàn màn hình (che khung app — khách chưa đăng nhập không cần thấy); nền 3D hiện phía sau thẻ kính. */
export default function LoginPage() {
  const needUser = Boolean(process.env.ADMIN_USER);
  return (
    <div data-bare className="fixed inset-0 z-50 overflow-y-auto bg-transparent">
      <main className="relative mx-auto flex min-h-full max-w-md flex-col justify-center px-5 py-12">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="relative">
            <span aria-hidden className="absolute inset-0 -z-10 scale-150 rounded-full bg-accent/40 blur-3xl" />
            <BrandMark size={84} />
          </div>
          <h1 className="display mt-6 text-5xl">Bi-Studio</h1>
          <p className="login-legible mt-4 text-base">Chào mừng trở lại. Nhập mật khẩu để vào xưởng.</p>
        </div>
        <Suspense fallback={<LoginForm needUser={needUser} next="/" />}>
          <LoginForm needUser={needUser} />
        </Suspense>
        <p className="login-legible mt-6 text-center text-sm">Trình duyệt này sẽ ghi nhớ đăng nhập 30 ngày — không cần nhập lại.</p>
      </main>
    </div>
  );
}
