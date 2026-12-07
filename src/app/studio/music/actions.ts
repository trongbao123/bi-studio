"use server";

import { revalidatePath } from "next/cache";
import { attempt, type ActionState } from "@/app/actions";
import { decideMusicTrack, MUSIC_MOODS, type MusicDecision } from "@/lib/music-library";
import { isStudioAuthorized } from "@/lib/studio-auth";

type ParsedDecision = { decision: MusicDecision } | { error: string };

/** Form đến từ client nên mọi trường phải kiểm lại: kênh phải có trong bảng mood, id không rỗng, status chỉ duyệt/bỏ qua. */
function parseDecision(form: FormData): ParsedDecision {
  const channel = String(form.get("channel") ?? "");
  const id = String(form.get("id") ?? "").trim();
  const status = String(form.get("status") ?? "");
  if (!Object.hasOwn(MUSIC_MOODS, channel)) return { error: "Kênh không hợp lệ." };
  if (!id) return { error: "Thiếu mã bài nhạc." };
  if (status !== "approved" && status !== "rejected") return { error: "Quyết định phải là duyệt hoặc bỏ qua." };
  return { decision: { channel, id, status } };
}

/** Chủ kênh duyệt hoặc bỏ qua một bài nhạc AI đang chờ; lưu ngay vào thư viện rồi làm mới trang `/studio/music`. */
export async function decideMusicTrackAction(_: ActionState, form: FormData): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };
  const parsed = parseDecision(form);
  if ("error" in parsed) return { error: parsed.error };
  return attempt(async () => {
    const found = await decideMusicTrack(parsed.decision);
    if (!found) throw new Error("Không tìm thấy bài này — trang có thể đã cũ, hãy tải lại.");
    revalidatePath("/studio/music");
    return parsed.decision.status === "approved" ? "Đã duyệt." : "Đã bỏ qua.";
  });
}
