import type { Edl } from "@/lib/crew/edl";

export function EdlTimeline({ edl }: { edl: Edl }) {
  return (
    <div className="space-y-3 text-sm">
      <ol className="grid max-h-80 gap-2 overflow-auto sm:grid-cols-2">
        {edl.shots.map((shot) => (
          <li key={shot.shotId} className="rounded-lg border border-border p-2">
            <span className="font-medium">{shot.shotId}</span>
            <p className="text-xs text-muted">{shot.transitionIn.type} · {shot.camera.move} · {shot.grade}</p>
          </li>
        ))}
      </ol>
      <p className="text-muted">{edl.music.length} đoạn nhạc · {edl.sfx.length} hiệu ứng âm thanh</p>
    </div>
  );
}
