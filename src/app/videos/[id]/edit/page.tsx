import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { parseId } from "@/lib/params";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { loadRadioEditor } from "@/lib/radio-editor/read";
import { readRadioHistory } from "@/lib/radio-editor/storage";
import { readRadioExportStatus } from "@/lib/radio-editor/export";
import { RadioEditor } from "./editor";
import "./editor.css";

/** Mỗi lần mở trang lấy lịch sử và bản sửa từ cùng revision. */
async function EditorPage({ params }: PageProps<"/videos/[id]/edit">) {
  await connection();
  if (!(await isStudioAuthorized())) notFound();
  const videoId = parseId((await params).id);
  const [history, job] = await Promise.all([readRadioHistory(videoId), readRadioExportStatus(videoId)]);
  const model = await loadRadioEditor(videoId, history.entries);
  if (!model) notFound();

  return <RadioEditor model={model} history={history} job={job} />;
}

/** Vỏ tải cho dữ liệu studio theo request. */
export default function Page(props: PageProps<"/videos/[id]/edit">) {
  return (
    <Suspense fallback={<p role="status">Đang mở Xưởng phim…</p>}>
      <EditorPage {...props} />
    </Suspense>
  );
}
