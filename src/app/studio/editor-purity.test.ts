import { ESLint } from "eslint";
import { expect, it } from "vitest";

it("keeps wall-clock reads out of the Studio editor component", async () => {
  const linter = new ESLint();
  const files = await linter.lintFiles(["src/app/studio/edit/[videoId]/page.tsx", "src/app/videos/[id]/workbench/load-workbench.ts", "src/app/videos/[id]/workbench/workbench.tsx"]);
  expect(files).toHaveLength(3);
  const purityFailures = files.flatMap(file => file.messages)
    .filter(({ ruleId }) => ruleId === "react-hooks/purity")
    .map(({ message }) => message);
  expect(purityFailures).toEqual([]);
}, 30_000);
