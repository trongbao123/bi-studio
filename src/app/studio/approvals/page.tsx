import { redirect } from "next/navigation";

/** Trùng tab "Chờ quyết định" của Hộp thư (cùng `studioApprovalQueue`) — giữ route cho link cũ. */
export default async function StudioApprovalsPage({ searchParams }: PageProps<"/studio/approvals">) {
  const { page } = await searchParams;
  redirect(`/studio/inbox?view=approvals${typeof page === "string" ? `&page=${page}` : ""}`);
}
