import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Noto_Serif } from "next/font/google";
import { Suspense } from "react";
import { WorkspaceNavigationHistory } from "@/components/workspace-back-link";
import { AppShell } from "@/components/app-shell";
import { ChannelSwitch } from "@/components/channel-switch";
import { AmbientBackground } from "@/components/three/ambient-root";
import { TopStatus } from "@/components/top-status";
import { StudioPauseHeader } from "@/components/crew/studio-pause-header";
import "./globals.css";
import "./studio/shell.css";

const font = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

// Tên truyện dùng serif như bìa sách. Chỉ là tiêu đề → không preload (đỡ 4 file font chặn băng thông đầu trang), chữ dự phòng hiện trước rồi đổi (swap).
const serif = Noto_Serif({
  variable: "--font-noto-serif",
  subsets: ["vietnamese", "latin"],
  weight: ["600", "800"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "Bi-Studio", template: "%s · Bi-Studio" },
  description: "Bi-Studio — studio video tự động: viết truyện, dựng video và đăng lên các kênh YouTube của chủ sở hữu.",
  appleWebApp: { capable: true, title: "Bi-Studio", statusBarStyle: "black" },
};

export const viewport: Viewport = { themeColor: "#06070b" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${font.variable} ${serif.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        {/* Nền 3D dùng chung (fixed, z-0). Shell nằm trên (z-10) và chỉ dùng mặt kính trong suốt để nền lộ ra. */}
        <WorkspaceNavigationHistory />
        <AmbientBackground />
        <div className="content-scrim" aria-hidden="true" />
        <AppShell
          pause={<Suspense fallback={null}><StudioPauseHeader /></Suspense>}
          channelSwitch={
            <Suspense fallback={null}>
              <ChannelSwitch />
            </Suspense>
          }
          status={
            <Suspense fallback={null}>
              <TopStatus />
            </Suspense>
          }
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
