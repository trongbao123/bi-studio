"use client";

import { Search } from "lucide-react";
import { useActionState, useState } from "react";
import { RadioImportStatus, type PixabayPreview, type RadioLibraryClip } from "@/lib/radio-library-types";
import { RadioScene } from "../../../../pipeline/enums/RadioScene.enum";
import { addRadioClip, changeRadioClipScene, retryPendingRadioImport, searchPixabay, setRadioClipDisabled } from "./radio-actions";
import { readScene, SCENE_LABELS } from "./radio-scenes";

/** Kích thước biểu tượng kính lúp. */
const SEARCH_ICON_SIZE = 17;
/** Trường biểu mẫu phân loại clip. */
const SCENE_FIELD = "scene";
/** Yêu cầu nhập lại một clip đã thất bại. */
const RETRY_IMPORT = "retry";
/** Trạng thái khi một yêu cầu khác đã nhập hoặc xếp hàng clip này. */
const ALREADY_IN_LIBRARY = "Clip đã có trong thư viện.";
/** Nút thao tác phụ của thẻ clip. */
const BUTTON = "btn-secondary min-h-11";
/** Lưới kết quả Pixabay trên điện thoại và màn hình rộng. */
const GRID = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

/** Các thuộc tính cần để gửi thay đổi cho một clip. */
type EditableClip = Pick<RadioLibraryClip, "id" | "scene" | "disabled" | "status">;
/** Kết quả thao tác mà biểu mẫu vừa gửi. */
interface Feedback {
  /** Xác nhận lưu thành công. */
  message?: string;
  /** Lý do tác vụ thất bại. */
  error?: string;
}
/** Kết quả từ lần tìm kiếm đã gửi gần nhất. */
interface SearchState {
  /** Danh sách clip có thể xem trước. */
  results?: PixabayPreview[];
  /** Lý do tìm kiếm thất bại. */
  error?: string;
}

/** Thông báo kết quả của biểu mẫu ngay bên cạnh thao tác. */
function FeedbackLine({ message, error }: Feedback) {
  if (error) {
    return <p role="alert" className="text-sm text-rose-300">{error}</p>;
  }

  return message ? <p role="status" className="text-sm text-muted">{message}</p> : null;
}

/** Danh sách bối cảnh dùng cho clip mới và clip trong thư viện. */
function SceneSelect({ scene, label }: { scene?: RadioScene; label: string }) {
  return <select name={SCENE_FIELD} aria-label={label} defaultValue={scene ?? RadioScene.Village}
    className="field min-h-11 min-w-0 flex-1">
    {Object.entries(SCENE_LABELS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
  </select>;
}

/** Đọc lựa chọn bối cảnh hợp lệ từ biểu mẫu. */
function selectedScene(form: FormData) {
  const scene = readScene(form.get(SCENE_FIELD));
  if (!scene) {
    throw new Error("Hãy chọn một bối cảnh trong danh sách.");
  }

  return scene;
}

/** Chỉ gửi trường người dùng vừa sửa, để thao tác bỏ clip không ghi đè phân loại mới. */
export function ClipManagement({ id, scene, disabled, status }: EditableClip) {
  const [feedback, action, pending] = useActionState(async (_previous: Feedback, form: FormData): Promise<Feedback> => {
    try {
      switch (form.get("operation")) {
        case "toggle": {
          await setRadioClipDisabled(id, !disabled);
          const message = disabled ? "Đã khôi phục clip." : "Đã bỏ clip.";
          return { message };
        }
        case SCENE_FIELD:
          await changeRadioClipScene(id, selectedScene(form));
          return { message: "Đã lưu bối cảnh." };
        case "requeue":
          await retryPendingRadioImport(id);
          return { message: "Đã xếp lại yêu cầu nhập." };
        case RETRY_IMPORT: {
          const queued = await addRadioClip(id, scene);
          const message = queued ? "Đã gửi yêu cầu xử lý lại." : ALREADY_IN_LIBRARY;
          return { message };
        }
        default:
          return { error: "Hãy chọn thao tác cho clip." };
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Chưa lưu được clip.";
      return { error: reason };
    }
  }, {});

  return <form action={action} aria-busy={pending} className="space-y-2">
    {status === RadioImportStatus.Pending && <button name="operation" value="requeue" disabled={pending}
      className={BUTTON}>Xếp lại</button>}
    {status === RadioImportStatus.Failed && <button name="operation" value={RETRY_IMPORT} disabled={pending}
      className={BUTTON}>Thử nhập lại</button>}
    <details className="border-t border-border pt-1">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium hover:text-gold">
        Đổi bối cảnh<span aria-hidden className="ml-1.5">▾</span>
      </summary>
      <div className="mb-2 flex gap-1.5">
        <SceneSelect key={scene} scene={scene} label={`Bối cảnh cho clip ${id}`} />
        <button name="operation" value={SCENE_FIELD} disabled={pending} className={BUTTON}>Lưu</button>
      </div>
    </details>
    <button name="operation" value="toggle" disabled={pending} className={BUTTON}>
      {disabled ? "Khôi phục" : "Bỏ clip"}
    </button>
    <FeedbackLine {...feedback} />
  </form>;
}

/** Xem trước kết quả trước khi gửi yêu cầu nhập lên runner. */
function SearchResult({ clip, scene }: { clip: PixabayPreview; scene?: RadioScene }) {
  const [feedback, action, pending] = useActionState(async (_previous: Feedback, form: FormData): Promise<Feedback> => {
    try {
      const queued = await addRadioClip(clip.id, selectedScene(form));
      const message = queued ? "Đã gửi yêu cầu thêm clip." : ALREADY_IN_LIBRARY;
      return { message };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Chưa gửi được yêu cầu thêm clip.";
      return { error: reason };
    }
  }, {});

  return <li className="glass overflow-hidden rounded-xl">
    <video src={clip.previewUrl} poster={clip.posterUrl} controls playsInline preload="none"
      aria-label={`Phát thử kết quả Pixabay ${clip.id}`} className="aspect-video w-full bg-black object-cover" />
    <div className="space-y-2 p-3">
      <p className="flex flex-wrap items-center justify-between gap-1">
        <a href={clip.pageUrl} target="_blank" rel="noreferrer" className="font-medium hover:text-gold hover:underline">Pixabay #{clip.id}</a>
        <span className="text-sm text-muted">{clip.seconds} giây</span>
      </p>
      <form action={action} aria-busy={pending} className="flex flex-wrap items-center gap-2">
        <SceneSelect scene={scene} label={`Gán bối cảnh cho clip ${clip.id}`} />
        <button className={BUTTON} disabled={pending || Boolean(feedback.message)}>Thêm vào thư viện</button>
      </form>
      <FeedbackLine {...feedback} />
    </div>
  </li>;
}

/** Kết quả tìm kiếm thuộc lần gửi biểu mẫu, độc lập với bộ lọc URL của thư viện. */
export function PixabaySearch({ scene }: { scene?: RadioScene }) {
  const [query, setQuery] = useState("");
  const [state, action, pending] = useActionState(async (_previous: SearchState, form: FormData): Promise<SearchState> => {
    try {
      const results = await searchPixabay(String(form.get("query") ?? ""));
      return { results };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Chưa tìm được clip trên Pixabay.";
      return { error: reason };
    }
  }, {});

  return <section aria-label="Tìm clip trên Pixabay" className="glass space-y-3 rounded-2xl p-3 sm:p-4">
    <form action={action} role="search" aria-busy={pending} className="flex flex-col gap-2 sm:flex-row">
      <input className="field min-h-11 min-w-0 flex-1" type="search" name="query" aria-label="Từ khoá tìm clip trên Pixabay"
        placeholder="Tìm clip, ví dụ: chợ quê…" required value={query} onChange={(event) => setQuery(event.target.value)} />
      <button className="btn-primary inline-flex min-h-11 items-center justify-center gap-2" disabled={pending}>
        <Search size={SEARCH_ICON_SIZE} aria-hidden />{pending ? "Đang tìm…" : "Tìm trên Pixabay"}
      </button>
    </form>
    <FeedbackLine error={state.error} />
    {state.results && (state.results.length > 0
      ? <ul aria-label="Kết quả Pixabay" className={GRID}>
        {state.results.map((clip) => <SearchResult key={clip.id} clip={clip} scene={scene} />)}
      </ul>
      : <p role="status" className="text-sm text-muted">Không tìm thấy clip phù hợp.</p>)}
  </section>;
}
