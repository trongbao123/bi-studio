import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { resolveRadioChanges, type RadioEditEntry } from "@/lib/radio-editor/storage-types";
import type { RadioEditorModel, RadioEditorSegment, RadioEditorCue } from "@/lib/radio-editor/types";
import { suggestRadioLine } from "./suggestion-client";
/** Khoảng cách giữa hai lượt đọc trạng thái runner. */
const JOB_POLL_MS = 8000;

/** Dữ liệu trang do Server Component tải sau khi xác thực. */
export interface RadioEditorProps {
  /** Bản dựng và dữ liệu kho đã lọc cho Studio. */
  model: RadioEditorModel;
  /** Revision và nhật ký của video đang mở. */
  history: { revision: number; entries: RadioEditEntry[] };
  /** Lần xuất gần nhất cùng revision đã xếp hàng. */
  job: { status: RadioJobStatus; revision: number; summary:string|null } | null;
}

/** Bản nháp và vị trí nhận kết quả gợi ý. */
interface SelectedDraft extends RadioEditorProps {
  /** Đoạn phát sở hữu câu đang sửa. */
  segment?: RadioEditorSegment;
  /** Câu được đưa vào yêu cầu AI. */
  cue?: RadioEditorCue;
  /** Mở bảng duyệt gợi ý. */
  openCaption: () => void;
}

/** Đồng bộ revision sau mỗi thao tác ghi và thăm dò job đang chạy. */
export function useRadioDraft({ model, history, job, segment, cue, openCaption }: SelectedDraft) {
  const router = useRouter();
  const [openHistory, setOpenHistory] = useState(false);
  const [message, setMessage] = useState("");
  const [suggestion, setSuggestion] = useState({ key: "", text: "" });
  const [busy, transition] = useTransition();
  const draft = { videoId: model.videoId, sourceAssetId: model.sourceAssetId, revision: history.revision };
  const activeJob = job?.status === RadioJobStatus.Queued || job?.status === RadioJobStatus.Running;
  const currentEdits = history.entries.filter((entry) => entry.sourceAssetId === model.sourceAssetId);
  const undoable = resolveRadioChanges(currentEdits).length > 0;
  const suggestionKey = `${history.revision}/${cue?.index}`;

  useEffect(() => {
    if (!activeJob) return;

    const timer = window.setInterval(() => router.refresh(), JOB_POLL_MS);

    return () => window.clearInterval(timer);
  }, [activeJob, router]);

  function run(action: () => Promise<{ ok: true } | { ok: false; message: string }>, success: string) {
    transition(async () => {
      setMessage("");
      try {
        const outcome = await action();
        const feedback = outcome.ok ? success : outcome.message;
        setMessage(feedback);
        router.refresh();
      } catch (error) {
        const detail =
          error instanceof Error && !("digest" in error)
            ? error.message
            : "Thao tác chưa hoàn tất. Hãy tải lại rồi thử lại.";
        setMessage(detail);
      }
    });
  }
  function requestSuggestion() {
    if (!cue || !segment) return;

    setMessage("Đang chờ runner viết gợi ý…");
    openCaption();
    setOpenHistory(false);
    transition(async () => {
      try {
        const text = await suggestRadioLine({ ...draft, segmentIndex: segment.index, cueIndex: cue.index });
        setSuggestion({ key: suggestionKey, text });
        setMessage("Gợi ý đã sẵn sàng trong bảng Lời.");
      } catch (error) {
        const feedback = error instanceof Error && !("digest" in error) ? error.message : "Chưa thể lấy gợi ý từ AI.";
        setMessage(feedback);
      }
    });
  }
  const suggestionText = suggestion.key === suggestionKey ? suggestion.text : "";

  return {
    openHistory,
    setOpenHistory,
    message,
    setMessage,
    suggestionText,
    busy,
    draft,
    activeJob,
    undoable,
    run,
    requestSuggestion,
  };
}
