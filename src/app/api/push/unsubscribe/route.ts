import { removePushSubscription } from "@/lib/push/send";
import { unsubscribeBodySchema } from "@/lib/push/request";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Xoá máy khỏi danh sách nhận push theo `endpoint`; 401 khi chưa đăng nhập, 400 khi body sai. */
export async function POST(req: Request) {
  if (!(await isStudioAuthorized())) return Response.json({ error: "Cần đăng nhập" }, { status: 401 });
  const parsed = unsubscribeBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  await removePushSubscription(parsed.data.endpoint);
  return Response.json({ ok: true });
}
