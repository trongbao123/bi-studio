"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { STATUS_LABEL } from "@/lib/flow/video-status";

type Choice = { id: number; title: string; status: keyof typeof STATUS_LABEL };
type PickerProps = { choices: Choice[]; selectedId?: number; pathname: string; filter: string };

/** Chuyển bản dựng trong cùng kênh, giữ vị trí của sơ đồ bên dưới. */
export function RenderPicker({ choices, selectedId, pathname, filter }: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const selected = choices.find(choice => choice.id === selectedId);
  const matches = choices.filter(choice => ("#" + choice.id + " " + choice.title).toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  return <section className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-surface-1 px-3 py-2">
    <span className="hidden shrink-0 text-sm text-muted sm:inline">Bản dựng</span>
    <button type="button" aria-haspopup="dialog" disabled={!choices.length} onClick={() => { setQuery(""); dialog.current?.showModal(); }}
      className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left hover:bg-surface-3">
      <span className="truncate">{selected ? "#" + selected.id + " · " + selected.title : "Chọn bản dựng"}</span><span aria-hidden="true">⌄</span>
    </button>
    <Link className="shrink-0 text-sm text-accent-2 hover:underline" href="/studio/pipeline">Tất cả bản dựng</Link>
    <dialog ref={dialog} aria-labelledby="render-picker-title" className="fixed inset-0 m-auto w-[min(38rem,94vw)] rounded-xl border border-border bg-surface-1 p-4 text-foreground shadow-xl backdrop:bg-black/60">
      <div className="mb-3 flex items-center justify-between"><h2 id="render-picker-title" className="font-semibold">Chọn bản dựng</h2>
        <button type="button" onClick={() => dialog.current?.close()} className="px-2 py-1 text-sm">Đóng</button></div>
      <input type="search" aria-label="Tìm bản dựng theo tên hoặc mã" placeholder="Tìm theo tên hoặc mã bản dựng…" value={query} onChange={event => setQuery(event.target.value)} className="mb-2 w-full rounded-md border border-border bg-surface-2 p-2" />
      <ul className="max-h-[52dvh] overflow-auto">{matches.map(choice =>
        <li key={choice.id}><Link href={pathname + "?video=" + choice.id + filter} prefetch={false} onClick={() => dialog.current?.close()} aria-current={choice.id === selectedId ? "page" : undefined}
          className="flex items-baseline justify-between gap-4 rounded px-2 py-2 hover:bg-surface-3 aria-[current=page]:bg-surface-3">
          <span>#{choice.id} · {choice.title}</span><span className="shrink-0 text-xs text-muted">{STATUS_LABEL[choice.status][0]}</span>
        </Link></li>)}</ul>
      {!matches.length && <p className="p-2 text-sm text-muted">Không tìm thấy bản dựng.</p>}
    </dialog>
  </section>;
}
