import { HUB_ROW_LIMIT } from "@/app/videos/constants/video-hub.constant";
import { loadHubWaits } from "@/app/videos/load-hub";
import { videoHubCards } from "@/lib/studio";

const EXIT_REACHED = 0;

const EXIT_EMPTY = 1;

const cards = await videoHubCards({ channel: null, limit: HUB_ROW_LIMIT });
const waits = await loadHubWaits(cards);
const reached = waits.size;

console.log(`REACH_COUNT=${reached} TOTAL=${cards.length} SOURCE=prod-ro`);
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
