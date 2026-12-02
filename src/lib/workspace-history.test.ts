import { describe, expect, it, vi } from "vitest";
import { observeWorkspaceHistory, hasWorkspaceBackEntry } from "./workspace-history";

describe("legacy workspace history", () => {
  it("preserves the real predecessor across pushes, replacements and browser traversal", () => {
    let index = 0;
    const entries: unknown[] = [{ tree: "initial" }];
    const history = {
      get state() { return entries[index]; },
      pushState: vi.fn((state: unknown) => { entries.splice(++index, entries.length, state); }),
      replaceState: vi.fn((state: unknown) => { entries[index] = state; }),
    };
    const stop = observeWorkspaceHistory(history);
    expect(hasWorkspaceBackEntry(history.state)).toBe(false);
    history.pushState({ tree: "inbox" });
    expect(history.state).toMatchObject({ tree: "inbox" });
    expect(hasWorkspaceBackEntry(history.state)).toBe(true);
    history.replaceState({ tree: "filtered" });
    expect(hasWorkspaceBackEntry(history.state)).toBe(true);
    index--;
    expect(hasWorkspaceBackEntry(history.state)).toBe(false);
    index++;
    expect(hasWorkspaceBackEntry(history.state)).toBe(true);
    stop();
  });
});
