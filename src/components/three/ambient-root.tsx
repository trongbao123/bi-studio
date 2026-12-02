"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { routeScene, type RouteScene } from "./route-scene";
import { pickProfile, readDeviceSignals } from "./tier";
import type { Engine } from "./engine";

/** Poster CSS: tối điện ảnh, hai quầng violet/cyan + nhiễu mịn. Là nền cho cả khi 3D chạy (canvas trong suốt). */
const NOISE_SVG =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const POSTER_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 0,
  pointerEvents: "none",
  backgroundColor: "#06070b",
  backgroundImage: [
    NOISE_SVG,
    "radial-gradient(ellipse 60% 50% at 18% 12%, rgba(124,92,255,.28), transparent 70%)",
    "radial-gradient(ellipse 55% 45% at 85% 88%, rgba(34,211,238,.18), transparent 70%)",
    "radial-gradient(ellipse 80% 60% at 50% 50%, rgba(124,92,255,.07), transparent 75%)",
  ].join(","),
};

const CANVAS_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100%",
  height: "100%",
  zIndex: 0,
  pointerEvents: "none",
};

function Poster() {
  return <div aria-hidden="true" style={POSTER_STYLE} />;
}

function Backdrop() {
  const pathname = usePathname();
  return <AnimatedBackdrop pathname={pathname} />;
}

const motionPreference = "(prefers-reduced-motion: reduce)";
function observeMotionPreference(listener: () => void) {
  const preference = window.matchMedia(motionPreference);
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}
const prefersReducedMotion = () => window.matchMedia(motionPreference).matches;
const serverReducedMotion = () => true;

function AnimatedBackdrop({ pathname }: { pathname: string }) {
  const reduced = useSyncExternalStore(observeMotionPreference, prefersReducedMotion, serverReducedMotion);
  const [fellBack, setFellBack] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const kindRef = useRef<RouteScene>(routeScene(pathname));

  useEffect(() => {
    const canvas = canvasRef.current;
    const profile = pickProfile(readDeviceSignals(process.env.NEXT_PUBLIC_AMBIENT === "off"));
    // Poster (reduced motion, máy yếu, ...) thì dừng ở đây: chunk three không bao giờ được tải.
    if (reduced || !canvas || profile.tier === "poster") return;
    let cancelled = false;
    void import("./engine").then(({ createEngine }) => {
      if (cancelled) return;
      const engine = createEngine({ canvas, profile, onPoster: () => setFellBack(true) });
      engineRef.current = engine;
      engine.setScene(kindRef.current);
    });
    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [reduced]);

  useEffect(() => {
    kindRef.current = routeScene(pathname);
    engineRef.current?.setScene(kindRef.current);
  }, [pathname]);

  return (
    <>
      <Poster />
      {reduced || fellBack ? null : <canvas ref={canvasRef} aria-hidden="true" style={CANVAS_STYLE} />}
    </>
  );
}

/** Nền 3D dùng chung (không prop). Mount một lần ở root layout. */
export function AmbientBackground() {
  return (
    <Suspense fallback={<Poster />}>
      <Backdrop />
    </Suspense>
  );
}
