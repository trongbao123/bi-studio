import { redirect } from "next/navigation";

/** Hộp thư trùng tab Video "Cần duyệt"/"Lỗi" — giữ route cho link cũ (Telegram, bookmark). */
export default async function Page({ searchParams }: PageProps<"/studio/inbox">) {
  const { view } = await searchParams;
  redirect(view === "approvals" ? "/videos?loc=review" : "/videos?loc=failed");
}
