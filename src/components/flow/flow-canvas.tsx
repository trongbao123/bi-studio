"use client";

import "@xyflow/react/dist/style.css";
import { Background, BackgroundVariant, Controls, MiniMap, PanOnScrollMode, ReactFlow, ReactFlowProvider, useNodesState, useStore, useReactFlow, type Edge, type Node } from "@xyflow/react";
import { memo, useCallback, useEffect, useMemo, useRef, useTransition } from "react";
import { resetFlowLayoutAction, saveFlowLayoutAction } from "@/app/actions";
import { edgeTone, TREE_EDGES } from "@/lib/flow/edges";
import { CARD_HEIGHT, CARD_WIDTH, defaultPositions, MAIN_ORDER, ROW_OF, subKey, type CanvasNodeId, type Orientation, type Pos } from "@/lib/flow/layout";
import type { CardId, CardView } from "@/lib/flow/model";
import { stageRects, type StageRect } from "@/lib/flow/stages";
import { subOffset, type SubView } from "@/lib/flow/subnodes";
import { edgeTypes } from "./flow-edge";
import { nodeTypes, STATE_COLOR } from "./nodes";

/** Khung nhìn ôm cả cây: chừa lề 6%, không phóng quá 100%. */
const FIT = { padding: 0.06, minZoom: 0.3, maxZoom: 1 } as const;
/** Thời gian pan/zoom mượt khi chọn thẻ hoặc sắp xếp lại (ms). */
const CAMERA_MS = 400;
/** Chọn thẻ thì zoom lên ít nhất mức này để chữ đọc được. */
const FOCUS_MIN_ZOOM = 0.8;
/** Mở trang: ôm cả cây chỉ khi vẫn đọc được (≥ 0,7); cây quá rộng thì tập trung vào thẻ đang chọn ở 0,85 (trước thu tới 0,3 → chữ li ti). */
const READABLE_ZOOM = 0.7;
const OPEN_ZOOM = 0.85;

/** Vừa chọn thẻ trong khoảng này thì coi việc đổi bề rộng canvas là hệ quả của lần chọn. */
const FOCUS_RECENT_MS = 600;

/** Vị trí mặc định (tương đối thẻ cha) của một node con trong hàng/cột các node con cùng cha. */
function defaultSubPosition(subs: SubView[], id: string, horizontal: boolean): Pos {
  const view = subs.find((x) => x.id === id);
  const siblings = subs.filter((x) => x.parent === view?.parent);
  return subOffset(siblings.findIndex((x) => x.id === id), CARD_WIDTH, horizontal, siblings.length);
}

function buildNodes(cards: Record<CardId, CardView>, subs: SubView[], layout: Record<CanvasNodeId, Pos>, subLayout: Record<string, Pos>, selected: CardId, orientation: Orientation): Node[] {
  const horizontal = orientation === "h";
  const main: Node[] = MAIN_ORDER.map((id) => ({
    id,
    type: "card",
    position: layout[id],
    data: { view: cards[id], selected: id === selected, row: ROW_OF[id], horizontal },
  }));
  // Node con gắn parentId nên đi theo thẻ cha khi kéo; vị trí tương đối với thẻ cha, kéo riêng được và lưu dưới khoá `sub:<id>`.
  const children: Node[] = subs.map((view) => ({
    id: view.id,
    type: "sub",
    parentId: view.parent,
    position: subLayout[subKey(view.id)] ?? defaultSubPosition(subs, view.id, horizontal),
    data: { view, row: ROW_OF[view.parent], horizontal },
  }));
  return [...main, ...children];
}

function buildEdges(cards: Record<CardId, CardView>, subs: SubView[]): Edge[] {
  const chain: Edge[] = TREE_EDGES.map(([from, to]) => ({
    id: `e-${from}-${to}`,
    source: from,
    sourceHandle: "out",
    target: to,
    type: "flow",
    data: { tone: edgeTone(from, to, cards) },
  }));
  const dotted: Edge[] = subs.map((x) => ({
    id: `s-${x.id}`,
    source: x.parent,
    sourceHandle: "tools",
    target: x.id,
    type: "flow",
    data: { tone: x.ok ? "done" : "idle", dock: true },
  }));
  return [...chain, ...dotted];
}

/** Màu từng giai đoạn (r,g,b) — tím nội dung, cyan giọng & ảnh, vàng dựng, jade đăng. */
const STAGE_TINT: Record<StageRect["id"], string> = { content: "124,92,255", assets: "34,211,238", build: "212,168,75", publish: "79,209,165" };

/**
 * Dải giai đoạn nằm SAU canvas (React Flow trong suốt): theo cùng phép biến đổi pan/zoom của khung nhìn, chỉ là vài thẻ div nên pan/zoom vẫn mượt.
 * Nhãn giữ cỡ chữ đọc được khi thu nhỏ (bù ngược theo zoom, tối đa 2×).
 */
const Lanes = memo(function Lanes({ rects, horizontal }: { rects: StageRect[]; horizontal: boolean }) {
  const [tx, ty, zoom] = useStore((s) => s.transform);
  const label = Math.min(13 / zoom, horizontal ? 26 : 17);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div style={{ transform: `translate(${tx}px, ${ty}px) scale(${zoom})`, transformOrigin: "0 0" }}>
        {rects.map((r) => {
          const tint = STAGE_TINT[r.id];
          // Dọc: nhãn xoay đứng sát mép trái dải (không bị dây từ trên xuống cắt ngang); ngang: nhãn nằm trên đầu dải.
          const place = horizontal ? { left: 22, top: 14 } : { left: 14, top: "50%", writingMode: "vertical-rl" as const, transform: "translateY(-50%) rotate(180deg)" };
          return (
            <div
              key={r.id}
              className="absolute rounded-[28px]"
              style={{
                left: r.x,
                top: r.y,
                width: r.w,
                height: r.h,
                border: `1px solid rgba(${tint},.16)`,
                background: `linear-gradient(${horizontal ? 180 : 90}deg, rgba(${tint},.09), rgba(${tint},.012) ${horizontal ? 70 : 55}%)`,
              }}
            >
              {/* Vệt sáng trôi chậm qua đầu dải (CSS, tắt khi giảm chuyển động). */}
              <span className="absolute inset-x-0 top-0 h-11 overflow-hidden rounded-t-[28px]" aria-hidden>
                <i className="lane-sheen block h-full w-1/4" style={{ background: `linear-gradient(90deg, transparent, rgba(${tint},.16), transparent)`, animationDelay: `${r.index * -2.2}s` }} />
              </span>
              <span className="absolute flex items-center gap-2 whitespace-nowrap font-semibold uppercase tracking-[.16em]" style={{ ...place, fontSize: label, color: `rgba(${tint},.9)` }}>
                <i className="block rounded-full" style={{ width: label * 0.5, height: label * 0.5, background: `rgb(${tint})`, boxShadow: `0 0 10px rgba(${tint},.7)` }} />
                {String(r.index + 1).padStart(2, "0")} · {r.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
});

type CanvasProps = {
  cards: Record<CardId, CardView>;
  subs: SubView[];
  layout: Record<CanvasNodeId, Pos>;
  /** Vị trí node con đã lưu (khoá `sub:<id>`, tương đối thẻ cha); thiếu thì về chỗ mặc định. */
  subLayout: Record<string, Pos>;
  selected: CardId;
  /** Đổi theo bảng chi tiết đóng/mở → canvas đổi bề rộng, cần ôm lại cả cây. */
  panelOpen: boolean;
  /** Tăng lên mỗi lần bấm "Sắp xếp lại" → về cây mặc định. */
  resetCount: number;
  /** Dọc / ngang — đổi hướng thì canvas dựng lại từ đầu (key) với bố cục của hướng đó. */
  orientation: Orientation;
  onPick: (id: CardId) => void;
};

/**
 * Canvas React Flow của màn flow. Tách riêng file để nạp lười (next/dynamic) — thư viện @xyflow không nằm trong JS đầu trang.
 */
export default function FlowCanvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

function Canvas({ cards, subs, layout, subLayout, selected, panelOpen, resetCount, orientation, onPick }: CanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState(buildNodes(cards, subs, layout, subLayout, selected, orientation));
  const edges = useMemo(() => buildEdges(cards, subs), [cards, subs]);
  // Dải giai đoạn theo vị trí thật của các thẻ chính (chỉ đổi khi có thẻ dời chỗ).
  const mainPositions = nodes.filter((n) => !n.parentId).map((n) => `${n.id}:${n.position.x},${n.position.y}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- khoá chuỗi mainPositions đã đại diện cho vị trí các thẻ chính
  const lanes = useMemo(() => stageRects(Object.fromEntries(nodes.filter((n) => !n.parentId).map((n) => [n.id, n.position])) as Record<CanvasNodeId, Pos>, orientation), [mainPositions, orientation]);
  const { setCenter, getNode, getNodes, getZoom, fitView } = useReactFlow();
  const [, startTransition] = useTransition();
  // useNodesState chỉ lấy giá trị đầu — dữ liệu mới từ server (render lại, đã đăng, polling) phải đẩy vào node, giữ nguyên vị trí.
  useEffect(() => {
    setNodes((ns) =>
      ns.map((n) => {
        const sub = subs.find((x) => x.id === n.id);
        return sub ? { ...n, data: { ...n.data, view: sub } } : { ...n, data: { ...n.data, view: cards[n.id as CardId] } };
      }),
    );
  }, [cards, subs, setNodes]);

  // Chọn thẻ: camera trượt mượt tới thẻ, giữ zoom hiện tại nhưng không nhỏ hơn FOCUS_MIN_ZOOM.
  const lastFocusAt = useRef(0);
  const focusOn = useCallback(
    (id: CardId) => {
      const n = getNode(id);
      if (!n) return;
      lastFocusAt.current = Date.now();
      const h = n.measured?.height ?? CARD_HEIGHT;
      void setCenter(n.position.x + CARD_WIDTH / 2, n.position.y + h / 2, { zoom: Math.max(getZoom(), FOCUS_MIN_ZOOM), duration: CAMERA_MS });
    },
    [getNode, setCenter, getZoom],
  );
  const fitAll = useCallback((duration = 0) => void fitView({ ...FIT, duration }), [fitView]);

  // Chọn thẻ từ nơi khác (dải "Đang kẹt") hoặc bấm trên canvas: tô viền thẻ chọn + camera tới thẻ. Lần dựng đầu giữ nguyên khung ôm cả cây.
  const firstSelect = useRef(true);
  useEffect(() => {
    setNodes((ns) => ns.map((n) => (n.parentId ? n : { ...n, data: { ...n.data, selected: n.id === selected } })));
    if (firstSelect.current) firstSelect.current = false;
    else focusOn(selected);
  }, [selected, setNodes, focusOn]);

  useEffect(() => {
    const onResize = () => fitAll();
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, [fitAll]);

  // Đóng/mở bảng chi tiết đổi bề rộng canvas → ôm lại cả cây sau khi layout xong.
  const firstPanel = useRef(true);
  useEffect(() => {
    if (firstPanel.current) return void (firstPanel.current = false);
    const t = setTimeout(() => {
      // Bảng vừa mở do chọn thẻ → canh lại theo thẻ đó thay vì ôm cả cây.
      if (Date.now() - lastFocusAt.current < FOCUS_RECENT_MS) focusOn(selected);
      else fitAll(CAMERA_MS);
    }, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi bảng đóng/mở, không phải mỗi lần đổi thẻ chọn
  }, [panelOpen]);

  const firstReset = useRef(true);
  useEffect(() => {
    if (firstReset.current) return void (firstReset.current = false);
    setNodes((ns) =>
      ns.map((n) => {
        if (!n.parentId) return { ...n, position: defaultPositions(orientation)[n.id as CanvasNodeId] };
        return { ...n, position: defaultSubPosition(subs, n.id, orientation === "h") };
      }),
    );
    requestAnimationFrame(() => fitAll(CAMERA_MS));
    startTransition(async () => void (await resetFlowLayoutAction(orientation)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi bấm "Sắp xếp lại"; đổi hướng thì canvas dựng lại từ đầu
  }, [resetCount, setNodes, fitAll]);

  // Kéo thả tự do (node con đi theo thẻ cha, kéo riêng thì lưu vị trí tương đối); lưu khi thả chuột.
  const savePositions = () => {
    // Node con chỉ lưu khi đã bị kéo khỏi chỗ mặc định (chỗ mặc định vẫn theo số node con hiện có).
    const moved = (n: Node) => !n.parentId || JSON.stringify(n.position) !== JSON.stringify(defaultSubPosition(subs, n.id, orientation === "h"));
    const positions = Object.fromEntries(getNodes().filter(moved).map((n) => [n.parentId ? subKey(n.id) : n.id, n.position]));
    startTransition(async () => void (await saveFlowLayoutAction(positions, orientation)));
  };

  return (
    <div className="relative h-full w-full">
      {/* Nền: quầng accent + vignette, rồi dải giai đoạn — cả hai nằm SAU thẻ và không bắt chuột. */}
      <div className="flow-vignette pointer-events-none absolute inset-0" aria-hidden />
      <Lanes rects={lanes} horizontal={orientation === "h"} />
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStop={savePositions}
      onNodeClick={(_, n) => {
        const id = (n.parentId ?? n.id) as CardId;
        onPick(id);
        focusOn(id);
      }}
      onInit={(inst) => {
        void Promise.resolve(inst.fitView(FIT)).then(() => {
          if (inst.getZoom() >= READABLE_ZOOM) return;
          const n = inst.getNode(selected);
          if (n) void inst.setCenter(n.position.x + CARD_WIDTH / 2, n.position.y + (n.measured?.height ?? CARD_HEIGHT) / 2, { zoom: OPEN_ZOOM });
        });
      }}
      nodesConnectable={false}
      minZoom={0.3}
      maxZoom={1.5}
      zoomOnScroll={false}
      // Giữ ⌘/Ctrl + cuộn (hoặc chụm 2 ngón trên trackpad) để thu nhỏ/phóng to; cuộn thường thì dời khung nhìn.
      zoomActivationKeyCode={["Meta", "Control"]}
      zoomOnDoubleClick={false}
      panOnScroll
      panOnScrollMode={PanOnScrollMode.Free}
      preventScrolling={false}
      colorMode="dark"
      proOptions={{ hideAttribution: true }}
      style={{ background: "transparent" }}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1.4} color="rgba(148,163,255,.2)" bgColor="transparent" />
      <Controls showInteractive={false} position="bottom-left" />
      <MiniMap
        pannable
        zoomable
        position="bottom-right"
        className="flow-minimap"
        maskColor="rgba(6,7,11,.72)"
        nodeBorderRadius={6}
        nodeStrokeWidth={0}
        nodeColor={(n) => (n.type === "sub" ? "transparent" : STATE_COLOR[(n.data as { view: CardView }).view.state])}
      />
    </ReactFlow>
    </div>
  );
}
