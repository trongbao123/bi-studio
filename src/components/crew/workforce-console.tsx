"use client";

import { ChevronDown, ChevronUp, Terminal } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

const CONSOLE_KEY = "studio.workforce.console";
const HEIGHT_KEY = "studio.workforce.console.height";
const MIN_HEIGHT = 100;
const MAX_HEIGHT = 430;
const DEFAULT_HEIGHT = 160;

export function WorkforceConsole({ children, connection }: { children: ReactNode; connection: ReactNode }) {
  const [open, setOpen] = useState(true);
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(CONSOLE_KEY) !== "closed");
      const stored = Number(localStorage.getItem(HEIGHT_KEY));
      if (stored >= MIN_HEIGHT && stored <= MAX_HEIGHT) setHeight(stored);
    } catch { /* Browser storage is optional. */ }
  }, []);
  function toggle() {
    try { localStorage.setItem(CONSOLE_KEY, open ? "closed" : "open"); } catch { /* Use in-memory state. */ }
    setOpen(!open);
  }
  function resize(value: number) {
    setHeight(value);
    try { localStorage.setItem(HEIGHT_KEY, String(value)); } catch { /* Use in-memory state. */ }
  }
  return <section className="workforce-console" aria-label="Activity Console">
    <header><button type="button" aria-expanded={open} aria-controls="crew-console-events" onClick={toggle}>
      <Terminal size={16} /> Nhật ký hoạt động {open ? <ChevronDown size={14}/> : <ChevronUp size={14}/>}
    </button>
    <div className="workforce-console-tools">{connection}
      {open && <input type="range" aria-label="Chiều cao nhật ký" min={MIN_HEIGHT} max={MAX_HEIGHT} step={10} value={height} onChange={event=>resize(event.target.valueAsNumber)}/>}
    </div></header>
    <div id="crew-console-events" hidden={!open} style={{maxHeight:height}}>{children}</div>
  </section>;
}
