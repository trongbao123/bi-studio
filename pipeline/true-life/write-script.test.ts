import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrueStory } from "./story-shelf";
import { writeEpisode, type Draft } from "./write-script";

vi.mock("@/lib/prompts/store", () => ({ promptText: (key: string, vars?: unknown) => `${key} ${JSON.stringify(vars ?? {})}` }));

const story: TrueStory = { key: "a", title: "Người mẹ", summary: "Tóm tắt", sources: [] };
const source = Array.from({ length: 64 }, (_, index) => `Đoạn nguồn số ${index + 1}.`);
const section = (part: number) =>
  Array.from({ length: 14 }, (_, index) => `Chi tiết thứ ${index + 1} của phần ${part} được người trong cuộc kể lại rất rõ ràng cho phóng viên nghe.`).join(" ");
const closing = " Mời bạn bình luận và đăng ký kênh.";
const plan = {
  tieuDe: "Người mẹ bán vé số",
  nhanVat: [{ ten: "Bà Tư", ta: "người mẹ" }],
  doan: Array.from({ length: 32 }, (_, index) => ({ y: `Ý ${index + 1}`, nguon: [{ tu: index * 2 + 1, den: index * 2 + 2 }] })),
};

let written = 0;
let reviews: unknown[] = [];
const prompts: Record<string, string[]> = {};

function answerFor(job: string, prompt: string) {
  (prompts[job] ??= []).push(prompt);
  if (job === "story-architect") return plan;
  if (job === "fact-check") return reviews.shift() ?? { doan: [] };

  const [, from, to] = /phần (\d+) đến (\d+)/.exec(prompt) ?? [];
  const start = from ? Number(from) : written + 1;
  const end = to ? Number(to) : Math.min(start + 4, 32);
  written = end;

  return { doan: Array.from({ length: end - start + 1 }, (_, index) => ({ loi: section(start + index) + (start + index === 32 ? closing : "") })) };
}

const ai = {
  name: "gia",
  generateText: vi.fn(),
  generateJson: vi.fn(async ({ job, prompt }: { job: string; prompt: string }) => answerFor(job, prompt)),
};

const run = (draft: Draft, save = vi.fn(async (_draft: Draft) => {})) =>
  writeEpisode({ ai: ai as never, story, source, draft, save }).then((episode) => ({ episode, save }));

beforeEach(() => {
  written = 0;
  reviews = [];
  for (const job of Object.keys(prompts)) delete prompts[job];
  ai.generateJson.mockClear();
});

describe("viết tập chuyện thật", () => {
  it("AC-3, AC-4: viết theo đề cương trỏ vào đoạn nguồn, cất nháp sau mỗi mẻ", async () => {
    const { episode, save } = await run({ sections: [] });

    expect(episode.title).toBe(plan.tieuDe);
    expect(episode.content.startsWith(section(1))).toBe(true);
    expect(episode.content).toContain(section(32));
    expect(prompts["story-architect"][0]).toContain("Đoạn nguồn số 64.");
    expect(save.mock.calls.length).toBeGreaterThan(7);
  });

  it("AC-3: đề cương trỏ ra ngoài nguồn bị trả lại", async () => {
    const broken = { ...plan, doan: plan.doan.map((item, index) => (index === 0 ? { ...item, nguon: [{ tu: 90, den: 91 }] } : item)) };
    ai.generateJson.mockImplementationOnce(async () => broken);

    await run({ sections: [] });

    const planCalls = ai.generateJson.mock.calls.filter(([request]) => request.job === "story-architect");
    expect(planCalls).toHaveLength(2);
  });

  it("AC-3: chi tiết trái nguồn thì mẻ đó được viết lại", async () => {
    reviews = [{ doan: [{ so: 2, cauSai: "Câu bịa", nguonNoi: "Nguồn nói khác", muc: "nang", sua: "Bỏ câu bịa" }] }];

    await run({ sections: [] });

    expect(prompts["script-doctor"][1]).toContain("Bỏ câu bịa");
  });

  it("AC-7: chạy lại thì viết tiếp từ phần đã cất, không lập đề cương lại", async () => {
    written = 30;
    const sections = Array.from({ length: 30 }, (_, index) => section(index + 1));

    const { episode } = await run({ plan, sections });

    expect(ai.generateJson.mock.calls.filter(([request]) => request.job === "story-architect")).toHaveLength(0);
    expect(ai.generateJson.mock.calls.filter(([request]) => request.job === "script-doctor")).toHaveLength(1);
    expect(episode.content).toContain(section(31));
  });
});
