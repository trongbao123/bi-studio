import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useHeldNotebook } from "./use-held-notebook";

/** Kịch bản ba khối, cảnh báo nằm ở khối thứ ba thuộc hồi 2. */
const CONTENT = "Một.\n\nHai.\n\nBà Hạnh năm nay 67 tuổi.";

/** Vị trí ký tự của cảnh báo. */
const OFFSET = CONTENT.indexOf("Bà Hạnh");

/** Trạng thái hook trả về. */
type Notebook = ReturnType<typeof useHeldNotebook>;

/** Phần tử giả ghi lại việc cuộn và nhận tiêu điểm. */
let elements: Map<string, { scrollIntoView: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> }>;

beforeEach(() => {
  elements = new Map();
  vi.stubGlobal("window", { requestAnimationFrame: (run: () => void) => run() });
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      const element = elements.get(id) ?? { scrollIntoView: vi.fn(), focus: vi.fn() };
      elements.set(id, element);

      return element;
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

/** Chạy lần lượt các bước trong lúc render (cập nhật pha render của React) rồi trả trạng thái cuối. */
function drive(steps: ((notebook: Notebook) => void)[]): Notebook {
  const queue = [...steps];
  let latest: Notebook | null = null;
  const Probe = () => {
    latest = useHeldNotebook({ content: CONTENT, warningOffset: OFFSET, blockActs: [1, 1, 2], actLabels: ["Bữa tối", "Tiếng đũa"], hasGlobalIssues: true });
    queue.shift()?.(latest);

    return null;
  };
  renderToStaticMarkup(createElement(Probe));

  return latest!;
}

it("AC-10 nhảy tới cảnh báo: mở hồi đang gập, thoát sửa, cuộn và trả tiêu điểm cho khối", () => {
  const notebook = drive([(state) => state.closeAll(), (state) => state.jumpToWarning()]);

  expect(notebook.openActs).toContain(2);
  expect(notebook.cursor).toBe(0);
  expect(notebook.editingIndex).toBeNull();
  expect(elements.get("held-block-2")?.focus).toHaveBeenCalled();
  expect(elements.get("held-block-2")?.scrollIntoView).toHaveBeenCalled();
});

it("AC-10 tới hồi từ mục lục: mở hồi đang gập rồi cuộn tới, không gập hồi đang mở", () => {
  const notebook = drive([(state) => state.closeAll(), (state) => state.goToAct(1), (state) => state.goToAct(1)]);

  expect(notebook.openActs).toEqual([1]);
  expect(elements.get("held-act-1")?.scrollIntoView).toHaveBeenCalled();
});

it("AC-4 Esc thoát ô sửa và trả tiêu điểm cho đúng khối vừa sửa", () => {
  const notebook = drive([(state) => state.startEdit(1), (state) => state.stopEdit()]);

  expect(notebook.editingIndex).toBeNull();
  expect(elements.get("held-block-1")?.focus).toHaveBeenCalled();
});

it("tiền tố mã DOM của hồi chỉ khai báo một nơi", () => {
  const hook = readFileSync(new URL("./use-held-notebook.ts", import.meta.url), "utf8");

  expect(hook).not.toContain("held-act-");
});
