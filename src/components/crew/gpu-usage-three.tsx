"use client";

import { useEffect, useRef } from "react";
import { AmbientLight, BoxGeometry, Color, DirectionalLight, Mesh, MeshStandardMaterial, OrthographicCamera, Scene, WebGLRenderer } from "three";
import type { DailyMetric } from "@/lib/studio/metric-series";

const CHART_HEIGHT = 176;
const COLUMN_HEIGHT = 2.3;
const COLUMN_WIDTH = 0.65;
const MAX_PIXEL_RATIO = 1.5;
type UsageBarsProps = { series: DailyMetric[] };

function addUsageColumns(scene: Scene, series: DailyMetric[]) {
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshStandardMaterial({ color: 0x24bfd0 });
  const emptyDayMaterial = new MeshStandardMaterial({ color: 0x788297, wireframe: true });
  const baseMaterial = new MeshStandardMaterial({ color: 0x424c60 });
  const peak = Math.max(1, ...series.map(({ value }) => value ?? 0));
  series.forEach(({ value }, index) => {
    const x = index - (series.length - 1) / 2;
    const base = new Mesh(geometry, value === null ? emptyDayMaterial : baseMaterial);
    base.scale.set(COLUMN_WIDTH, 0.025, COLUMN_WIDTH);
    base.position.set(x, 0, 0);
    scene.add(base);
    if (!value) return;
    const height = value / peak * COLUMN_HEIGHT;
    const column = new Mesh(geometry, material);
    column.scale.set(COLUMN_WIDTH, height, COLUMN_WIDTH);
    column.position.set(x, height / 2, 0);
    scene.add(column);
  });
  return () => {
    geometry.dispose();
    material.dispose();
    baseMaterial.dispose();
    emptyDayMaterial.dispose();
  };
}

/** Draw only on mount or resize; release the context when the chart closes. */
export default function SpatialUsage({ series }: UsageBarsProps) {
  const host = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const container = host.current;
    const notice = fallback.current;
    if (!container || !notice) return;
    container.hidden = false;
    notice.hidden = true;
    const showFallback = () => {
      container.hidden = true;
      notice.hidden = false;
    };
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    } catch {
      showFallback();
      return;
    }
    const scene = new Scene();
    scene.background = new Color(0x131822);
    scene.add(new AmbientLight(0xffffff, 2));
    const light = new DirectionalLight(0xffffff, 3);
    light.position.set(-3, 6, 5);
    scene.add(light);
    const disposeColumns = addUsageColumns(scene, series);
    const camera = new OrthographicCamera(-4, 4, 2, -2, 0.1, 40);
    camera.position.set(1.7, 3.7, 10);
    camera.lookAt(0, 1, 0);
    container.appendChild(renderer.domElement);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const draw = () => {
      const width = container.clientWidth;
      if (width <= 0) return;
      const aspect = width / CHART_HEIGHT;
      const halfHeight = Math.max(1.7, 4 / aspect);
      camera.left = -halfHeight * aspect;
      camera.right = halfHeight * aspect;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(width, CHART_HEIGHT);
      renderer.render(scene, camera);
    };
    const lost = showFallback;
    renderer.domElement.addEventListener("webglcontextlost", lost);
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    draw();
    return () => {
      observer.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      disposeColumns();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [series]);
  return <>
    <div ref={host} aria-hidden="true" className="overflow-hidden rounded-md" />
    <p ref={fallback} hidden role="status" className="text-xs text-muted">WebGL chưa khả dụng. Số liệu từng ngày ở biểu đồ bên dưới.</p>
  </>;
}
