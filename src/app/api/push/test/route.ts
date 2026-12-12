import { sendWebPush } from "@/lib/push/send";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** "Gửi thử": đẩy một thông báo tới mọi máy đã đăng ký, trả số máy nhận được để UI báo. */
export async function POST() {
  if (!(await isStudioAuthorized())) return Response.json({ error: "Cần đăng nhập" }, { status: 401 });
  const result = await sendWebPush({ title: "Bi-Studio", body: "Thông báo thử — máy này đã nhận được.", url: "/settings/ai" });
  return Response.json(result);
}
