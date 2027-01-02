import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrueStory } from "./story-shelf";
import { writeEpisode, type Draft } from "./write-script";

vi.mock("@/lib/prompts/store", () => ({ promptText: (key: string, vars?: unknown) => `${key} ${JSON.stringify(vars ?? {})}` }));

const TOTAL = 36;
const story: TrueStory = { key: "a", title: "Người mẹ", summary: "Tóm tắt", cautions: "Không nêu tên người bị án.", sources: [] };
const source = Array.from({ length: TOTAL * 2 }, (_, index) => `Đoạn nguồn số ${index + 1}.`);
const section = (part: number, sentences = 17) =>
  Array.from({ length: sentences },(_, index) =>`Chi tiết thứ ${index + 1} của phần ${part} được người trong cuộc kể lại rất rõ ràng cho phóng viên nghe.`).join(" ");
const closing = " Mời bạn bình luận và đăng ký kênh.";
const plan = {
  tieuDe: "Người mẹ bán vé số",
  nhanVat: [{ ten: "Bà Tư", ta: "người mẹ" }],
  doan: Array.from({ length: TOTAL },(_, index) => ({ y: `Ý ${index + 1}`, nguon: [{ tu: index * 2 + 1, den: index * 2 + 2 }] })),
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
  const end = to ? Number(to) : Math.min(start + 4, TOTAL);
  written = end;

  return { doan: Array.from({ length: end - start + 1 }, (_, index) => ({ loi: section(start + index) + (start + index === TOTAL ? closing : "") })) };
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
    expect(episode.content).toContain(section(TOTAL));
    expect(prompts["story-architect"][0]).toContain(`Đoạn nguồn số ${TOTAL * 2}.`);
    expect(save.mock.calls.length).toBeGreaterThan(7);
  });

  it("AC-3: lưu ý riêng của chuyện tới tay người lập dàn ý, người viết và cả hai lượt soát", async () => {
    await run({ sections: [] });

    const everyPrompt = [...prompts["story-architect"], ...prompts["script-doctor"], ...prompts["fact-check"]];
    expect(everyPrompt.filter((prompt) => !prompt.includes(story.cautions))).toEqual([]);
  });

  it("AC-3: lượt sửa phần mở đầu không được đọc lại câu của phần nằm sau lô", async () => {
    const retold = "Chi tiết thứ 1 của phần 20 được người trong cuộc kể lại rất rõ ràng cho phóng viên nghe.";
    const sections = Array.from({ length: TOTAL }, (_, index) => section(index + 1) + (index + 1 === TOTAL ? closing : ""));
    const opening = [`${retold} ${section(1)}`, ...sections.slice(1, 5)].map((loi) => ({ loi }));
    reviews = [{ doan: [{ so: 1, muc: "nang", loi: "Mở đầu nhạt." }] }];
    ai.generateJson.mockImplementationOnce(async ({ job, prompt }) => answerFor(job, prompt));
    ai.generateJson.mockImplementationOnce(async () => ({ doan: opening }));

    const { episode } = await run({ plan, sections });

    expect(episode.content.startsWith(retold)).toBe(false);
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
    written = 31;
    const sections = Array.from({ length: 31 },(_, index) => section(index + 1));

    const { episode } = await run({ plan, sections });

    expect(ai.generateJson.mock.calls.filter(([request]) => request.job === "story-architect")).toHaveLength(0);
    expect(ai.generateJson.mock.calls.filter(([request]) => request.job === "script-doctor")).toHaveLength(1);
    expect(episode.content).toContain(section(32));
  });

  it("AC-7: nháp đã soát cả tập thì không gọi AI nữa", async () => {
    const sections = Array.from({ length: TOTAL }, (_, index) => section(index + 1) + (index + 1 === TOTAL ? closing : ""));

    await run({ plan, sections, isPolished: true });

    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it("AC-3: lô viết sai số đoạn bị trả lại", async () => {
    written = 31;
    const sections = Array.from({ length: 31 }, (_, index) => section(index + 1));
    ai.generateJson.mockImplementationOnce(async () => ({ doan: [32, 33, 34, 35].map((part) => ({ loi: section(part) })) }));

    await run({ plan, sections });

    expect(prompts["script-doctor"][0]).toContain("Lô này cần đúng 5 đoạn, bản trước có 4.");
  });

  it("AC-3: lô ngoài khoảng ký tự bị trả lại", async () => {
    written = 31;
    const sections = Array.from({ length: 31 }, (_, index) => section(index + 1));
    const short = [32, 33, 34, 35, 36].map((part) => ({ loi: `Phần ${part} ngắn.` }));
    ai.generateJson.mockImplementationOnce(async () => ({ doan: short }));

    await run({ plan, sections });

    expect(prompts["script-doctor"][0]).toMatch(/Lô này dài \d+ ký tự, cần \d+-\d+\./);
  });

  it("AC-3: lô vượt cận trên của lô bị trả lại dù từng đoạn vẫn đúng cỡ", async () => {
    written = 31;
    const sections = Array.from({ length: 31 }, (_, index) => section(index + 1));
    const long = [32, 33, 34, 35].map((part) => ({ loi: section(part, 21) }));
    const last = { loi: section(TOTAL, 20) + closing };
    ai.generateJson.mockImplementationOnce(async () => ({ doan: [...long, last] }));

    await run({ plan, sections });

    expect(prompts["script-doctor"][0]).toMatch(/Lô này dài \d+ ký tự, cần \d+-\d+\./);
    expect(prompts["script-doctor"][0]).not.toMatch(/Đoạn \d+:/);
  });
});
