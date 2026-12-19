import { redirect } from "next/navigation";

/** Xưởng phim gộp vào Truyện (mỗi chương một hàng) — giữ route cho link cũ. */
export default function Page() {
  redirect("/stories");
}
