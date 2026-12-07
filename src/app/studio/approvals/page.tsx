import { redirect } from "next/navigation";

/** Trùng tab Video "Cần duyệt" — giữ route cho link cũ. */
export default function Page() {
  redirect("/videos?loc=review");
}
