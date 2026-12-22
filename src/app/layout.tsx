import type { Metadata, Viewport } from "next";
import { Archivo, Be_Vietnam_Pro, Noto_Serif, Source_Serif_4 } from "next/font/google";
import { Suspense } from "react";
import { WorkspaceNavigationHistory } from "@/components/workspace-back-link";
import { AppShell } from "@/components/app-shell";
import { AmbientBg } from "@/components/shell/ambient-bg";
import { ChannelSwitch } from "@/components/channel-switch";
import { SidebarMachineSlot } from "@/components/shell/sidebar-machine-slot";
import { TodayBadge } from "@/components/today-badge";
import { AmbientBackground } from "@/components/three/ambient-root";
import { TopStatus } from "@/components/top-status";
import { StudioPauseHeader } from "@/components/crew/studio-pause-header";
import "./globals.css";
import "./studio/shell.css";
import "./ui-tokens.css";

const font = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

/** Chữ tiêu đề và giao diện của bản sắc Phòng chiếu; tiêu đề dùng trục độ rộng hẹp. */
// clean-scan-allow: next/font bắt buộc giá trị literal
const archivo = Archivo({ variable: "--font-archivo", subsets: ["vietnamese", "latin"], axes: ["wdth"], display: "swap" });

/** Chữ đọc chương của bản sắc Phòng chiếu. */
// clean-scan-allow: next/font bắt buộc giá trị literal
const sourceSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["vietnamese", "latin"], display: "swap", preload: false });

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
    <html lang="vi" className={`${font.variable} ${serif.variable} ${archivo.variable} ${sourceSerif.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        {/* Nền 3D chỉ dựng ở trang công khai (fixed, z-0); trang làm việc nền phẳng. Shell nằm trên (z-10). */}
        <WorkspaceNavigationHistory />
        <AmbientBackground />
        <Suspense fallback={null}><AmbientBg /></Suspense>
        <AppShell
          pause={<Suspense fallback={null}><StudioPauseHeader /></Suspense>}
          todayBadge={<Suspense fallback={null}><TodayBadge /></Suspense>}
          channelSwitch={<ChannelSwitch />}
          machine={<SidebarMachineSlot />}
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
