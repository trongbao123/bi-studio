"use client";

import { ClipboardCheck, Eraser, ExternalLink, Image as ImageIcon, LockOpen, Loader2, PenLine, RotateCcw, ScanSearch, Type, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runVideoToolAction, type VideoToolResult } from "@/app/videos/[id]/tool-actions";
import type { VideoToolId } from "@/lib/flow/video-tools";

const ICON_SIZE = 20;

const LINK_ICON_SIZE = 16;

type ToolCopy = { label: string; icon: LucideIcon; hint: string; confirm: string };

export const VIDEO_TOOL_COPY: Record<VideoToolId, ToolCopy> = {
  requc: { label: "Chấm QC lại", icon: ScanSearch, hint: "Chấm lại chất lượng bản đã dựng, không dựng lại.", confirm: "Chấm QC lại bản đã dựng của video này? Không dựng lại, mất vài phút." },
  rerender: { label: "Dựng lại", icon: RotateCcw, hint: "Dựng lại cả video từ đầu.", confirm: "Dựng lại video này từ đầu? Bản đã dựng sẽ bị thay." },
  lifethumbs: { label: "Làm lại thumbnail", icon: ImageIcon, hint: "AI viết lại chữ và vẽ lại 3 thumbnail từ truyện.", confirm: "Làm lại thumbnail? 3 thumbnail cũ sẽ bị thay (video đã đăng thì thumbnail trên YouTube đổi luôn)." },
  retitle: { label: "Đặt lại tiêu đề", icon: Type, hint: "Trả tiêu đề về đúng tiêu đề truyện, cả trong Studio và trên YouTube.", confirm: "Đặt lại tiêu đề về đúng tiêu đề truyện? Video đã đăng sẽ đổi tiêu đề trên YouTube." },
  doctorscore: { label: "Chấm lại kịch bản", icon: ClipboardCheck, hint: "Cho Script Doctor chấm lại điểm kịch bản, không sửa truyện.", confirm: "Chấm lại điểm kịch bản của truyện này? Chỉ chấm điểm, không sửa truyện." },
  liferewrite: { label: "Viết lại truyện", icon: PenLine, hint: "Viết lại cả truyện; ảnh và giọng đã làm sẽ bị xoá.", confirm: "Viết lại truyện này từ đầu? Ảnh và giọng đọc đã làm sẽ bị XOÁ và video phải dựng lại. Không hoàn tác được." },
  lifecleanup: { label: "Dọn ảnh cũ", icon: Eraser, hint: "Xoá nốt ảnh và giọng của truyện cũ rồi cho video vào hàng dựng; không viết lại truyện.", confirm: "Dọn ảnh và giọng của truyện cũ? Chúng sẽ bị XOÁ và video phải dựng lại. Không hoàn tác được." },
  unlock: { label: "Bỏ khoá hàng", icon: LockOpen, hint: "Cho video được dựng dù truyện chưa viết lại xong.", confirm: "Bỏ khoá? Video sẽ được dựng ngay cả khi truyện chưa viết lại xong." },
};

/** Gọi công cụ video: hỏi xác nhận, chạy server action, giữ kết quả để hiện "đã gửi lệnh" + link Actions. */
export function useVideoTool(videoId: number) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<VideoToolResult>({});
  const run = (tool: VideoToolId) => {
    if (!window.confirm(VIDEO_TOOL_COPY[tool].confirm)) return;
    startTransition(async () => {
      const next = await runVideoToolAction(videoId, tool);
      setResult(next);
      if (next.ok) router.refresh();
    });
  };
  return { run, pending, result };
}

/** Thông báo kết quả công cụ: xanh khi đã gửi lệnh (kèm link theo dõi), đỏ khi lỗi. */
export function VideoToolResultNote({ result }: { result: VideoToolResult }) {
  if (result.ok) return (
    <p role="status" className="text-base text-jade">
      {result.ok}{" "}
      {result.runsUrl && <a href={result.runsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">Xem tiến trình <ExternalLink size={LINK_ICON_SIZE} aria-hidden="true" /></a>}
    </p>
  );
  if (result.error) return <p role="alert" className="text-base text-danger">{result.error}</p>;
  return null;
}

/** Lưới nút công cụ (≥48px) của trang chi tiết video; mỗi nút có một dòng nói rõ nó làm gì. */
export function VideoToolButtons({ videoId, tools }: { videoId: number; tools: VideoToolId[] }) {
  const { run, pending, result } = useVideoTool(videoId);
  if (!tools.length) return <p className="text-base text-muted">Video đang chạy hoặc đã đăng — chưa có công cụ nào dùng được lúc này.</p>;
  return (
    <div className="space-y-3">
      <ul className="grid gap-2 sm:grid-cols-2">
        {tools.map((tool) => {
          const { label, icon: Icon, hint } = VIDEO_TOOL_COPY[tool];
          return (
            <li key={tool}>
              <button type="button" disabled={pending} onClick={() => run(tool)} className="btn-secondary flex min-h-14 w-full items-center gap-3 !px-4 !py-2 text-left">
                {pending ? <Loader2 size={ICON_SIZE} className="shrink-0 animate-spin" aria-hidden="true" /> : <Icon size={ICON_SIZE} className="shrink-0" aria-hidden="true" />}
                <span className="min-w-0">
                  <span className="block text-base font-semibold">{label}</span>
                  <span className="block text-sm font-normal text-muted">{hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <VideoToolResultNote result={result} />
    </div>
  );
}
