import { redirect } from "next/navigation";

/** Gộp vào trang Tình trạng (hạn mức AI + GPU Kaggle ở cột phải) — giữ route cho link cũ. */
export default function Page() {
  redirect("/studio/monitor");
}
