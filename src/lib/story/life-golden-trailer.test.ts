import { expect, it } from "vitest";
import { LIFE_GOLDEN_CASES_2 } from "../../../scripts/golden-cases/life-part2";

it("LIFE-TRAILER-OPENING AC-1 golden covers a valid generated trailer and individual grounding failures", async () => {
  const golden = LIFE_GOLDEN_CASES_2.find(item => item.name === "life-teaser-issues");
  expect(golden).toBeDefined();
  const output = await golden!.run();
  expect(output).toContain("=== trailerValid ===\n\n");
  expect(output).toContain("=== trailerNumbers ===\n[life.trailer_issue_numbers]");
  expect(output).toContain("=== trailerName ===\n[life.trailer_issue_name]");
  expect(output).toContain("=== trailerQuestion ===\n\n");
});

it("các phản ví dụ golden về tên và số vẫn nêu đúng xung đột tiêu đề", async () => {
  const golden = LIFE_GOLDEN_CASES_2.find(item => item.name === "life-teaser-issues");
  const output = await golden!.run();
  const examples = output.split("=== trailerValid ===")[1].split("=== all ===")[0];
  expect(examples).not.toContain("[life.opening_issue_promise]");
});
