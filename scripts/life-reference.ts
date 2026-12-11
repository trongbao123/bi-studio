import { collectLifeReferences } from "../pipeline/life-reference";

const args = process.argv.slice(2);
const separator = args.indexOf("--");
if (separator >= 0) args.splice(separator, 1);
const command = args.length ? `lifereference:${args.join(":")}` : "lifereference";
collectLifeReferences(command).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
