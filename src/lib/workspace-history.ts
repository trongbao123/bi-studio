const WORKSPACE_BACK = "__biStudioHasBackEntry";
type WorkspaceHistory = Pick<History, "state" | "pushState" | "replaceState">;

function isHistoryRecord(state: unknown): state is Record<string, unknown> {
  return state !== null && typeof state === "object" && Object.getPrototypeOf(state) === Object.prototype;
}

/** The marker belongs to this browser history entry and survives traversing back and forward. */
export function hasWorkspaceBackEntry(state: unknown): boolean {
  return isHistoryRecord(state) && state[WORKSPACE_BACK] === true;
}

/** Mark successful app-router pushes on browsers without the same-origin Navigation API. */
export function observeWorkspaceHistory(history: WorkspaceHistory) {
  const previousPush = history.pushState;
  const previousReplace = history.replaceState;
  const push: History["pushState"] = function (state, title, url) {
    const stored = isHistoryRecord(state) ? { ...state, [WORKSPACE_BACK]: true } : state;
    previousPush.call(history, stored, title, url);
  };
  const replace: History["replaceState"] = function (state, title, url) {
    const preserveBack = hasWorkspaceBackEntry(history.state) && isHistoryRecord(state);
    previousReplace.call(history, preserveBack ? { ...state, [WORKSPACE_BACK]: true } : state, title, url);
  };
  history.pushState = push;
  history.replaceState = replace;
  return () => {
    if (history.pushState === push) history.pushState = previousPush;
    if (history.replaceState === replace) history.replaceState = previousReplace;
  };
}
