import { savePushSubscription } from "@/lib/push/send";
import { subscribeBodySchema } from "@/lib/push/request";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Lưu máy vừa bật thông báo. proxy.ts đã chặn người chưa đăng nhập; kiểm lại ở đây để route không phụ thuộc cấu hình proxy. */
export async function POST(req: Request) {
  if (!(await isStudioAuthorized())) return Response.json({ error: "Cần đăng nhập" }, { status: 401 });
  const parsed = subscribeBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Dữ liệu đăng ký không hợp lệ" }, { status: 400 });
  const { endpoint, keys } = parsed.data;
  await savePushSubscription({ endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent: req.headers.get("user-agent") });
  return Response.json({ ok: true });
}
