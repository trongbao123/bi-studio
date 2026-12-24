import { HUB_ROW_LIMIT } from "@/app/videos/constants/video-hub.constant";
import { toHubItems } from "@/app/videos/hub-model";
import { videoHubCards } from "@/lib/studio";

const EXIT_REACHED = 0;

const EXIT_EMPTY = 1;

const cards = await videoHubCards({ channel: null, limit: HUB_ROW_LIMIT });
const items = toHubItems({ cards, waits: new Map() });
const stopped = items.filter((item) => item.isStopped);
const reached = stopped.length;

console.log(`REACH_COUNT=${reached} TOTAL=${cards.length} SOURCE=prod-ro`);
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
