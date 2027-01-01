import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { BOOKS } from "./book-shelf";
import type { ScriptSection } from "./script-rules";
import { planProblems, writeEpisode, type EpisodePlan, type WriterDraft } from "./write-script";

vi.mock("@/lib/prompts/store", () => ({ promptText: (key: string) => key }));

const SECTION_COUNT = 50;
const SECTION_CHARS = 1350;
const source = Array.from({ length: 500 }, (_, index) => `Paragraph ${index + 1}.`);

const plan = (): EpisodePlan => ({
  tieuDe: "Con Chó Săn | Truyện Trinh Thám Audio",
  nhanVat: [{ ten: "Holmes", ta: "thám tử" }],
  loiGiai: "Hung thủ là người hàng xóm.",
  doan: Array.from({ length: SECTION_COUNT }, (_, index) => ({ ten: `ĐOẠN ${index + 1}`, y: "ý chính", nguon: [{ tu: index * 10 + 1, den: index * 10 + 10 }] })),
});

function sectionOf(section: number): ScriptSection {
  const lines: string[] = [];
  while (lines.join("\n").length < SECTION_CHARS) {
    lines.push(`Ở đoạn ${section}, người canh cổng đếm tới bước chân thứ ${lines.length} rồi mới dám quay đầu nhìn lại.`);
  }

  if (section === 1) {
    lines.push("Đây là Trinh Thám Nửa Đêm.");
  }

  if (section === SECTION_COUNT) {
    lines.push("Bạn viết xuống phần bình luận nhé. Bạn bấm đăng ký kênh giúp tôi.");
  }

  return { tieuDe: `ĐOẠN ${section}`, loi: lines.join("\n") };
}

const calls: string[] = [];
let written = 0;
let failAtSection = Number.POSITIVE_INFINITY;

function fakeAi(): RoutedTextProvider {
  const answers: Record<string, () => unknown> = {
    "detective.plan": plan,
    "detective.write": () => {
      if (written >= failAtSection) {
        throw new Error("hết lượt");
      }

      const sections = Array.from({ length: 5 }, (_, index) => sectionOf(written + index + 1));
      written += sections.length;

      return { doan: sections };
    },
    "detective.script_review": () => ({ doan: [] }),
    "detective.final_review": () => ({ doan: [] }),
  };
  const generateJson = async ({ prompt }: { prompt: string }) => {
    calls.push(prompt);

    return answers[prompt]();
  };

  return { name: "giả", generateJson, generateText: vi.fn() } as unknown as RoutedTextProvider;
}

describe("viết một tập", () => {
  const saved: WriterDraft[] = [];
  const save = async (draft: WriterDraft) => {
    saved.push(structuredClone(draft));
  };
  const write = (draft: WriterDraft) => writeEpisode({ ai: fakeAi(), book: BOOKS[0], nextBook: BOOKS[1], source, draft, save });

  beforeEach(() => {
    calls.length = 0;
    saved.length = 0;
    written = 0;
    failAtSection = Number.POSITIVE_INFINITY;
  });

  it("AC-1: ra kịch bản đủ 50 đoạn theo khuôn", async () => {
    const { title, content } = await write({ sections: [] });

    expect(title).toContain("Truyện Trinh Thám Audio");
    expect(content.match(/^# \d+\. /gm)).toHaveLength(SECTION_COUNT);
  });

  it("AC-4: hỏng giữa chừng thì lượt sau viết tiếp, không lập lại dàn ý", async () => {
    failAtSection = 20;
    await expect(write({ sections: [] })).rejects.toThrow("hết lượt");
    const kept = saved.at(-1);
    expect(kept?.sections).toHaveLength(20);

    calls.length = 0;
    failAtSection = Number.POSITIVE_INFINITY;
    await write(kept ?? { sections: [] });

    expect(calls).not.toContain("detective.plan");
    expect(calls.filter((prompt) => prompt === "detective.write")).toHaveLength(6);
  });

  it("bản đã soát xong thì lượt sau dùng luôn, không gọi AI nữa", async () => {
    await write({ sections: [] });
    const finished = saved.at(-1);
    expect(finished?.isPolished).toBe(true);

    calls.length = 0;
    await write(finished ?? { sections: [] });
    expect(calls).toEqual([]);
  });
});

describe("dàn ý", () => {
  it("dàn ý đúng thì đạt", () => {
    expect(planProblems(plan(), source.length)).toEqual([]);
  });

  it.each<[string, (draft: EpisodePlan) => void, string]>([
    ["trỏ ngoài sách", (draft) => { draft.doan[3].nguon = [{ tu: 480, den: 900 }]; }, "ngoài"],
    ["khoảng ngược", (draft) => { draft.doan[3].nguon = [{ tu: 30, den: 20 }]; }, "ngoài"],
    ["bỏ phần cuối sách", (draft) => { draft.doan = draft.doan.map((section) => ({ ...section, nguon: [{ tu: 1, den: 9 }] })); }, "phần cuối"],
    ["dồn hết vào cuối sách", (draft) => { draft.doan = draft.doan.map((section) => ({ ...section, nguon: [{ tu: 451, den: 500 }] })); }, "phần nhỏ"],
    ["thiếu đoạn", (draft) => { draft.doan = draft.doan.slice(0, 12); }, "đoạn"],
    ["tiêu đề quá dài", (draft) => { draft.tieuDe = "a".repeat(101); }, "tiêu đề"],
  ])("%s thì phải sửa", (_, spoil, expected) => {
    const draft = plan();
    spoil(draft);

    expect(planProblems(draft, source.length).join(" ").toLowerCase()).toContain(expected);
  });
});
