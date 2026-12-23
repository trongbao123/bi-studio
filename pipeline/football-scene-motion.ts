import { SceneMotionType } from "@/lib/football/enums/SceneMotionType.enum";
import type { LayerMotion, SceneLayer } from "./football-scene-draw";

const DEFAULT_SECONDS = 0.6;
const DEFAULT_PERIOD = 2.4;

interface Placement {
  x: string;
  y: string;
  rotation?: string;
}

interface Timed {
  layer: SceneLayer;
  motion: LayerMotion;
  progress: string;
}

const eased = (progress: string) => `(1-pow(1-${progress},2))`;

function slide({ layer, motion, progress }: Timed): Placement {
  const { x, y } = layer.box;
  const { dx = 0, dy = 0 } = motion;
  const rest = `(1-${eased(progress)})`;

  return { x: `${x}+${dx}*${rest}`, y: `${y}+${dy}*${rest}` };
}

function arc({ layer, motion, progress }: Timed): Placement {
  const { x, y } = layer.box;
  const { dx = 0, dy = 0, amount = 0 } = motion;

  return { x: `${x}+${dx}*(1-${progress})`, y: `${y}+${dy}*(1-${progress})-${amount}*4*${progress}*(1-${progress})` };
}

function along({ values, progress }: { values: number[]; progress: string }): string {
  const steps = values.length - 1;
  const position = `(${progress}*${steps})`;
  let expression = String(values[steps]);
  for (let at = steps - 1; at >= 0; at--) {
    const from = values[at];
    const change = values[at + 1] - from;
    expression = `if(lt(${position},${at + 1}),${from}+${change}*(${position}-${at}),${expression})`;
  }

  return expression;
}

function path({ layer, motion, progress }: Timed): Placement {
  const { x, y } = layer.box;
  const points = motion.points ?? [];
  const across = points.map((point) => x + point.x);
  const down = points.map((point) => y + point.y);

  return { x: along({ values: across, progress }), y: along({ values: down, progress }) };
}

function bob({ layer, motion }: Timed): Placement {
  const { x, y } = layer.box;
  const { amount = 0, seconds = DEFAULT_PERIOD } = motion;

  return { x: String(x), y: `${y}+${amount}*sin(2*PI*(t-${layer.at})/${seconds})` };
}

function strike({ layer, motion }: Timed): Placement {
  const { x, y } = layer.box;
  const { amount = 0, seconds = DEFAULT_PERIOD } = motion;
  const rotation = `-${amount}*abs(cos(PI*max(0,t-${layer.at})/${seconds}))`;

  return { x: String(x), y: String(y), rotation };
}

function spin({ layer, motion }: Timed): Placement {
  const { x, y } = layer.box;
  const { seconds = DEFAULT_PERIOD } = motion;

  return { x: String(x), y: String(y), rotation: `2*PI*t/${seconds}` };
}

function tear({ layer, motion, progress }: Timed): Placement {
  const { x, y } = layer.box;
  const { dx = 0, dy = 0, amount = 0 } = motion;

  return { x: `${x}+${dx}*${progress}`, y: `${y}+${dy}*pow(${progress},2)`, rotation: `${amount}*${progress}` };
}

const MOTIONS: Readonly<Record<SceneMotionType, (timed: Timed) => Placement>> = {
  [SceneMotionType.SLIDE]: slide,
  [SceneMotionType.ARC]: arc,
  [SceneMotionType.PATH]: path,
  [SceneMotionType.BOB]: bob,
  [SceneMotionType.STRIKE]: strike,
  [SceneMotionType.SPIN]: spin,
  [SceneMotionType.TEAR]: tear,
};

/** Biểu thức ffmpeg cho vị trí, góc xoay và khoảng hiện của một lớp. */
export function motionFilters(layer: SceneLayer): { x: string; y: string; rotate: string; enable: string } {
  const { at, until, motion, box } = layer;
  const still = { x: String(box.x), y: String(box.y), rotation: undefined };
  const seconds = motion?.seconds ?? DEFAULT_SECONDS;
  const progress = `min(1,max(0,(t-${at})/${seconds}))`;
  const placed: Placement = motion ? MOTIONS[motion.type]({ layer, motion, progress }) : still;
  const rotate = placed.rotation ? `,rotate=a='${placed.rotation}':c=none` : "";
  const enable = until === undefined ? "" : `:enable='between(t,${at},${until})'`;

  return { x: placed.x, y: placed.y, rotate, enable };
}
