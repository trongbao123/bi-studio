import { redirect } from "next/navigation";

/** Danh sách bản dựng trùng trang Video — Video là chỗ duy nhất quản lý video. */
export default function Page() {
  redirect("/videos");
}
