import { collectLifeReferences } from "../pipeline/life-reference";

const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
const command = args.length ? `lifereference:${args.join(" ")}` : "lifereference";
collectLifeReferences(command).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
