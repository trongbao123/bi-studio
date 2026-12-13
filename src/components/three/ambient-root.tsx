"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { realmForPath } from "@/lib/scene3d/xianxia/realm";
import { backdropView } from "./backdrop-state";
import { parseBackdropDebug } from "./debug-flags";
import { pickProfile, readDeviceSignals, type Tier } from "./tier";
import type { Engine } from "./engine";

/** Nền dự phòng tối khi ảnh poster chưa tải xong; poster cõi nằm dưới canvas 3D. */
const FALLBACK_COLOR = "#05060a";

const CANVAS_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100%",
  height: "100%",
  zIndex: 0,
  pointerEvents: "none",
};

function Poster({ url }: { url: string }) {
  const style: CSSProperties = {
    position: "fixed",
    inset: 0,
    zIndex: 0,
    pointerEvents: "none",
    backgroundColor: FALLBACK_COLOR,
    backgroundImage: `url(${url})`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
  return <div aria-hidden="true" style={style} />;
}

const motionPreference = "(prefers-reduced-motion: reduce)";
function observeMotionPreference(listener: () => void) {
  const preference = window.matchMedia(motionPreference);
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}
const prefersReducedMotion = () => window.matchMedia(motionPreference).matches;
const serverReducedMotion = () => true;

/** Tier theo thiết bị, đo một lần cho cả phiên (đo cần tạo canvas thăm dò WebGL). */
let measuredTier: Tier | null = null;
function deviceTier(): Tier {
  measuredTier ??= pickProfile(readDeviceSignals(process.env.NEXT_PUBLIC_AMBIENT === "off")).tier;
  return measuredTier;
}
const observeNothing = () => () => {};
const serverTier = (): Tier => "poster";

function Backdrop() {
  const pathname = usePathname();
  const reduced = useSyncExternalStore(observeMotionPreference, prefersReducedMotion, serverReducedMotion);
  const tier = useSyncExternalStore(observeNothing, deviceTier, serverTier);
  const [fellBack, setFellBack] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const pathRef = useRef(pathname);
  const view = backdropView({ pathname, reducedMotion: reduced, fellBack, tier });

  useEffect(() => {
    const canvas = canvasRef.current;
    // Poster (reduced motion, máy yếu, ...) thì dừng ở đây: chunk three không bao giờ được tải.
    if (!view.canvas || !canvas) return;
    let cancelled = false;
    const profile = pickProfile(readDeviceSignals(process.env.NEXT_PUBLIC_AMBIENT === "off"));
    const debug = parseBackdropDebug(window.location.search);
    void import("./engine")
      .then(({ createEngine }) => createEngine({ canvas, profile, debug, onPoster: () => setFellBack(true) }))
      .then((engine) => {
        if (cancelled) {
          engine.dispose();
          return;
        }
        engineRef.current = engine;
        engine.setRealm(realmForPath(pathRef.current));
      })
      .catch((error: unknown) => {
        console.error("[ui3d] không khởi động được nền 3D", error);
        if (!cancelled) setFellBack(true);
      });
    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [view.canvas]);

  useEffect(() => {
    pathRef.current = pathname;
    engineRef.current?.setRealm(realmForPath(pathname));
  }, [pathname]);

  return (
    <>
      <Poster url={view.posterUrl} />
      {view.canvas ? <canvas ref={canvasRef} aria-hidden="true" style={CANVAS_STYLE} /> : null}
    </>
  );
}

/** Nền 3D dùng chung (không prop). Mount một lần ở root layout. */
export function AmbientBackground() {
  return (
    <Suspense fallback={<Poster url={backdropView({ pathname: "/", reducedMotion: true, fellBack: false, tier: "poster" }).posterUrl} />}>
      <Backdrop />
    </Suspense>
  );
}
