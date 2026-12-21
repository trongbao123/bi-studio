import { pasteStoryAction } from "./actions";
import { ActionForm } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { WriteButton } from "@/components/write-button";
import { ChapterDraftField } from "@/lib/story/enums/ChapterDraftField.enum";

/** Chiều cao ô dán truyện từ web AI, tính theo dòng. */
const PASTE_ROWS = 10;

/**
 * Khối viết bằng web: copy prompt, dán kết quả từ Gemini/ChatGPT rồi lưu và dựng.
 * @param props - Chương chưa duyệt, prompt thủ công và việc chương đã có chữ chưa
 * @returns Khối đầu trang cho chương chưa duyệt
 */
export function WebWritePanel({ chapterId, prompt, hasContent }: { chapterId: number; prompt: string; hasContent: boolean }) {
  return (
    <section aria-label="Viết bằng web" className="glass space-y-4 rounded-2xl p-4">
      <h2 className="text-lg font-bold">Viết bằng web (Gemini / ChatGPT)</h2>
      <p className="text-base text-muted">Copy prompt, dán lên web viết, rồi dán kết quả (chữ thường hoặc JSON có &quot;content&quot;) vào ô dưới.</p>
      <div className="grid gap-3 sm:grid-cols-2 [&_button]:min-h-12 [&_button]:w-full [&_button]:!text-base">
        <CopyButton text={prompt} label="Copy prompt" />
        <WriteButton chapterId={chapterId} label={hasContent ? "AI máy viết lại" : "AI máy viết"} />
      </div>
      <ActionForm
        action={pasteStoryAction.bind(null, chapterId)}
        submitLabel="Lưu và dựng"
        pendingLabel="Đang lưu…"
        className="space-y-3"
        buttonClassName="min-h-12 w-full !text-base sm:w-auto"
      >
        <label className="label" htmlFor={ChapterDraftField.Paste}>Dán truyện từ web</label>
        <textarea id={ChapterDraftField.Paste} name={ChapterDraftField.Paste} rows={PASTE_ROWS} required
          className="field font-serif !text-[17px] leading-[1.8]" placeholder="Dán nguyên văn truyện hoặc JSON {&quot;title&quot;: …, &quot;content&quot;: …}" />
      </ActionForm>
    </section>
  );
}
