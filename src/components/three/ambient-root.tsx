"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { posterUrl } from "@/lib/scene3d/xianxia/poster";
import { backdropView, effectiveRealmChoice } from "./backdrop-state";
import { parseBackdropDebug } from "./debug-flags";
import { createDeviceTierMemo } from "./device-tier";
import { launchEngine, type LaunchHandle } from "./engine-launch";
import { currentRealmOverride, subscribeRealmOverride } from "./realm-override";
import { pickProfile, profileForTier, readDeviceSignals, type Tier } from "./tier";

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
  return (
    <>
      <div aria-hidden="true" style={style} />
      <div className="content-scrim" aria-hidden="true" />
    </>
  );
}

const motionPreference = "(prefers-reduced-motion: reduce)";
function observeMotionPreference(listener: () => void) {
  const preference = window.matchMedia(motionPreference);
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}
const prefersReducedMotion = () => window.matchMedia(motionPreference).matches;
const serverReducedMotion = () => true;

const AMBIENT_OFF = process.env.NEXT_PUBLIC_AMBIENT === "off";

/** Tier theo thiết bị, đo lại khi người dùng đổi giảm chuyển động (đo cần tạo canvas thăm dò WebGL). */
const deviceTier = createDeviceTierMemo(() => pickProfile(readDeviceSignals(AMBIENT_OFF)).tier);
const currentTier = (): Tier => deviceTier(prefersReducedMotion());
const serverTier = (): Tier => "poster";

const observeNothing = () => () => {};
const clientPathname = () => window.location.pathname;
const serverRealmOverride = () => null;

/** Server không biết route đang mở nên không vẽ poster. */
const serverPathname = () => null;

/** Poster khi chunk nền chưa sẵn sàng: theo route đang mở (pathname chỉ biết ở client; server không biết route nên không vẽ). */
function FallbackPoster() {
  const pathname = useSyncExternalStore(observeNothing, clientPathname, serverPathname);
  const override = useSyncExternalStore(subscribeRealmOverride, currentRealmOverride, serverRealmOverride);

  if (pathname === null) return null;

  const choice = effectiveRealmChoice(pathname, override);
  if (!choice) return null;

  return <Poster url={posterUrl(choice.realm)} />;
}

function Backdrop() {
  const pathname = usePathname();
  const reduced = useSyncExternalStore(observeMotionPreference, prefersReducedMotion, serverReducedMotion);
  const tier = useSyncExternalStore(observeMotionPreference, currentTier, serverTier);
  const [fellBack, setFellBack] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<LaunchHandle | null>(null);
  const override = useSyncExternalStore(subscribeRealmOverride, currentRealmOverride, serverRealmOverride);
  const pathRef = useRef(pathname);
  const overrideRef = useRef(override);
  const view = backdropView({ pathname, reducedMotion: reduced, fellBack, tier, override });

  useEffect(() => {
    const canvas = canvasRef.current;
    // Poster (reduced motion, máy yếu, ...) thì dừng ở đây: chunk three không bao giờ được tải.
    if (!view.canvas || !canvas) return;

    const launched = launchEngine({
      canvas,
      profile: profileForTier(tier),
      debug: parseBackdropDebug(window.location.search),
      importEngine: () => import("./engine"),
      currentRealm: () => effectiveRealmChoice(pathRef.current, overrideRef.current),
      onPoster: () => setFellBack(true),
      onFailure: (error) => {
        console.error("[ui3d] không khởi động được nền 3D", error);
        setFellBack(true);
      },
    });
    engineRef.current = launched;
    return () => {
      launched.stop();
      engineRef.current = null;
    };
  }, [view.canvas, tier]);

  useEffect(() => {
    pathRef.current = pathname;
    overrideRef.current = override;
    const choice = effectiveRealmChoice(pathname, override);
    if (choice) engineRef.current?.setRealm(choice);
  }, [pathname, override]);

  return (
    <>
      {view.posterUrl ? <Poster url={view.posterUrl} /> : null}
      {view.canvas ? <canvas ref={canvasRef} aria-hidden="true" style={CANVAS_STYLE} /> : null}
    </>
  );
}

/** Nền 3D dùng chung (không prop). Mount một lần ở root layout. */
export function AmbientBackground() {
  return (
    <Suspense fallback={<FallbackPoster />}>
      <Backdrop />
    </Suspense>
  );
}
