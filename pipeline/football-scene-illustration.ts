import { FRAME_HEIGHT, FRAME_RATE, FRAME_WIDTH } from "@/lib/football/constants/scene.constant";

const OVERSIZE = 1.1;
const SHADE_TOP = 320;
const SHADE_BOTTOM_AT = 850;
const SHADE_OPACITY = 0.55;
const LOOPED = `loop=loop=-1:size=1:start=0,setpts=N/(${FRAME_RATE}*TB)`;

interface Painting {
  input: number;
  from: string;
  to: string;
  seconds: number;
}

/** Filter phủ tranh toàn khung, trượt chậm, làm tối dải tít và dải phụ đề cho dễ đọc. */
export function illustrationFilters({ input, from, to, seconds }: Painting): string[] {
  const width = Math.round(FRAME_WIDTH * OVERSIZE);
  const height = Math.round(FRAME_HEIGHT * OVERSIZE);
  const spareX = width - FRAME_WIDTH;
  const spareY = height - FRAME_HEIGHT;
  const cover = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
  const picture = `[${input}:v]${cover},format=rgba,${LOOPED}[painting]`;
  const pan = `overlay=x='-${spareX}*t/${seconds}':y='-${spareY}*t/${seconds}':eval=frame`;
  const shade = `color=black@${SHADE_OPACITY}:t=fill`;
  const top = `drawbox=x=0:y=0:w=iw:h=${SHADE_TOP}:${shade}`;
  const bottom = `drawbox=x=0:y=${SHADE_BOTTOM_AT}:w=iw:h=ih-${SHADE_BOTTOM_AT}:${shade}`;
  const placed = `[${from}][painting]${pan},${top},${bottom}[${to}]`;

  return [picture, placed];
}
