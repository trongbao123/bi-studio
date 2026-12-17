import { NextResponse } from "next/server";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { loadActiveWriteProgress, loadWriteProgress } from "@/lib/story/write-progress-query";

export const dynamic = "force-dynamic"; // clean-scan-allow: Next.js route segment export must be local.

/** Không cho trình duyệt hay CDN giữ bản cũ của tiến độ. */
const NO_STORE = { "Cache-Control": "no-store" };

/** Mã chương hợp lệ (số nguyên dương an toàn) hoặc null. */
function parseChapterId(param: string): number | null {
  const chapterId = Number(param);
  const isDigits = /^\d+$/.test(param);
  const isUsable = isDigits && Number.isSafeInteger(chapterId) && chapterId > 0;

  return isUsable ? chapterId : null;
}

/** Tiến độ viết: `?chapterId=<n>` cho một chương, bỏ trống cho danh sách đang viết. Cần đăng nhập Studio. */
export async function GET(request: Request) {
  if (!(await isStudioAuthorized())) {
    return new Response("Cần đăng nhập", { status: 401 });
  }

  const param = new URL(request.url).searchParams.get("chapterId");
  if (param === null) {
    const items = await loadActiveWriteProgress();

    return NextResponse.json({ items }, { headers: NO_STORE });
  }

  const chapterId = parseChapterId(param);
  if (chapterId === null) {
    return new Response("Mã chương không hợp lệ", { status: 400 });
  }

  const item = await loadWriteProgress(chapterId);
  const items = item ? [item] : [];

  return NextResponse.json({ items }, { headers: NO_STORE });
}
