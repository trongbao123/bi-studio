import { buildMonitorBoard } from "@/lib/studio/monitor/build-monitor-board";
import { loadMonitorFacts } from "@/lib/studio/monitor/facts-query";

const EXIT_REACHED = 0;

const EXIT_EMPTY = 1;

const now = new Date();
const facts = await loadMonitorFacts(now);
const { jobTotal, faults, oldCount } = buildMonitorBoard({ facts, now });

console.log(`FAULTS=${faults.length} OLD=${oldCount}`);
console.log(`REACH_COUNT=${jobTotal} TOTAL=${facts.videos.length} SOURCE=prod-ro`);
const exitCode = jobTotal > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
