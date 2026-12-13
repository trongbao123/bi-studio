import type { Tier } from "./tier";

export type RendererOptions = {
  antialias: false;
  alpha: false;
  powerPreference: "high-performance" | "low-power";
  preserveDrawingBuffer: false;
};

const HIGH_PERFORMANCE_TIERS: readonly Tier[] = ["cinematic", "hero"];

/** Tuỳ chọn WebGLRenderer: không alpha (poster nằm dưới), GPU rời cho cinematic/hero, GPU tiết kiệm cho tier nhẹ. */
export function rendererOptions(tier: Tier): RendererOptions {
  const powerPreference = HIGH_PERFORMANCE_TIERS.includes(tier) ? "high-performance" : "low-power";
  return { antialias: false, alpha: false, powerPreference, preserveDrawingBuffer: false };
}
