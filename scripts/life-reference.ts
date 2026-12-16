import { collectLifeReferences } from "../pipeline/life-reference";
import { runRivalFeed, runRivalUndo } from "../pipeline/life-rival-feed";

const args = process.argv.slice(2);
const separator = args.indexOf("--");
if (separator >= 0) args.splice(separator, 1);
/** Lệnh con đầu tiên và các cờ đi kèm. */
const [subcommand, ...flags] = args;
const command = args.length ? `lifereference:${args.join(":")}` : "lifereference";

/** Chọn pha chạy: gom đối thủ, hoàn tác mẫu hoặc luồng tham khảo cũ. */
const run = (): Promise<void> => {
  if (subcommand === "rivals") {
    return runRivalFeed({ dryRun: flags.includes("--dry-run") });
  }
  if (subcommand === "rivals-undo") {
    return runRivalUndo();
  }

  return collectLifeReferences(command);
};
run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
