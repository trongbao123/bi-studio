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
      {(edl.music.length > 0 || edl.sfx.length > 0) && (
        <details>
          <summary className="text-muted">{edl.music.length} đoạn nhạc · {edl.sfx.length} hiệu ứng âm thanh</summary>
          <ul className="mt-1 max-h-48 space-y-1 overflow-auto">
            {edl.music.map((music) => <li key={`music:${music.from}:${music.to}:${music.mood}`}>Nhạc · {music.from}–{music.to}s · {music.mood}</li>)}
            {edl.sfx.map((effect) => <li key={`sfx:${effect.at}:${effect.type}:${effect.duration}`}>SFX · {effect.at}s · {effect.type} · {effect.duration}s</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
