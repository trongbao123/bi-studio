import { fixturePlaybook } from "../../tests/fixtures/life-meta-playbook";
import { z } from "zod";
import { textProvider } from "@/lib/ai";
import type { Chapter, Series } from "@/db/schema";
import { joinGolden, type GoldenCase } from "./golden-case";

/** Bản giả của `generateJson`: ghi lại system/prompt/schema rồi trả giá trị dựng sẵn cho từng lượt gọi. */
type CapturingProvider = {
  /** Hàm thay cho `generateJson` của bộ định tuyến AI. */
  generateJson: (req: { system?: string; prompt: string; schema: z.ZodType }) => Promise<unknown>;
};

/** Khoá file private của từng mẫu golden pipeline không dùng; lấy giá trị hằng hoặc hàm đều được (cùng file chạy ở code cũ và mới). */
function resolved<T>(value: T | (() => T)): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

/** Giá trị export tên cũ (hằng) hoặc tên mới (hàm) của module, tuỳ code đang chạy là bản nào. */
function exported(moduleExports: object, oldName: string, newName: string): unknown {
  const table = moduleExports as Record<string, unknown>;

  return resolved(table[oldName] ?? table[newName]);
}

/** Các loại sprite quân đội. */
const SPRITE_KINDS = ["infantry", "cavalry", "elephant", "general", "ship", "cannon"] as const;
/** Chủ thể tranh lịch sử giả. */
const HISTORY_SUBJECT = "chủ thể";
/** Bối cảnh tranh lịch sử giả. */
const HISTORY_SETTING = "Đại Việt 1789";

/** JSON schema (gồm mọi `.describe`) của một schema zod, ổn định để so byte. */
function schemaText(schema: z.ZodType): string {
  return JSON.stringify(z.toJSONSchema(schema));
}

/** Chạy `run` với AI giả: mỗi lượt gọi ghi lại yêu cầu và trả `answers[lượt]`; trả về toàn bộ yêu cầu đã ghi + kết quả. */
async function withCapturedAi(answers: unknown[], run: () => Promise<unknown>): Promise<string> {
  const provider = textProvider() as unknown as CapturingProvider;
  const requests: string[] = [];
  provider.generateJson = async (req) => {
    const system = req.system ?? "";
    requests.push(joinGolden({ system, prompt: req.prompt, schema: schemaText(req.schema) }));

    return answers[requests.length - 1];
  };
  try {
    const result = await run();
    requests.push(joinGolden({ result: JSON.stringify(result) }));
  } finally {
    delete (provider as Partial<CapturingProvider>).generateJson;
  }

  return requests.join("\n#####\n");
}

/** Đường dẫn module prompts của pipeline. */
const PROMPTS_MODULE = "../../pipeline/prompts";
/** Ngoại hình nhân vật giả thứ nhất. */
const LOOK_A = "look A";
/** Ngoại hình nhân vật giả thứ hai. */
const LOOK_B = "look B";

/** Truyện tiên hiệp giả. */
const XIANXIA_SERIES = { id: 1, title: "Truyện Giả Một", genre: "Tiên hiệp", premise: "Cốt truyện giả.", bible: "Nhân vật giả A và B. ".repeat(200), channel: "main" } as unknown as Series;
/** Truyện đời giả. */
const LIFE_SERIES = { id: 2, title: "Kênh Giả Hai", genre: "Chuyện đời", premise: "", bible: "b", channel: "main" } as unknown as Series;
/** Chương giả dùng chung. */
const CHAPTER = {
  id: 9,
  number: 3,
  title: "Vợ Chồng Sống Chung 20 Năm, Đêm Ấy Chị Đọc Tin Nhắn Trong Điện Thoại Chồng",
  outline: "Người kể: người vợ, xưng tôi\nLời hứa: Chị đọc tin nhắn trong điện thoại chồng giữa bếp.\nChữ thumbnail: VỢ CŨ TRỞ VỀ",
  summary: "Tóm tắt giả.",
  content: "Nội dung truyện giả.",
} as unknown as Chapter;

/** Prompt vẽ tranh lịch sử có và không có lời đọc của cảnh. */
async function historyGolden(): Promise<Record<string, string>> {
  const art = await import("../../pipeline/scene-art");
  const historyInput = { subject: HISTORY_SUBJECT, setting: HISTORY_SETTING };
  const history = art.historyArtPrompt({ ...historyInput, narration: "voi giẫm lên quân địch" });
  const historyBare = art.historyArtPrompt(historyInput);

  return { history, historyBare };
}

/** Mọi hằng/hàm dựng prompt ảnh thuần của pipeline, ghép thành một đầu ra. */
async function imageConstantsGolden(): Promise<string> {
  const hero = await import("../../pipeline/hero");
  const sprites = await import("../../pipeline/sprites");
  const thumb = await import("../../pipeline/thumb-plan");
  const plan = await import("../../pipeline/i2v-plan");
  const sweep = await import("../../pipeline/i2v-sweep");
  const images = await import("../../pipeline/images");
  const spriteLines = SPRITE_KINDS.map((kind) => sprites.spritePrompt({ kind, side: "phe A", era: "thế kỷ 13" }));
  const historySections = await historyGolden();
  const softened = images.softenPrompt("a bloody battle, wounded soldiers , stabbing the enemy");
  const sections = {
    hero: hero.heroPrompt("nhân vật giả"),
    spriteStyle: String(exported(sprites, "SPRITE_STYLE", "spriteStyle")),
    sprites: spriteLines.join("\n"),
    thumbStyle: JSON.stringify(exported(thumb, "THUMB_STYLE", "thumbStyles")),
    motionNegative: String(exported(plan, "MOTION_NEGATIVE", "motionNegative")),
    motionSuffix: String(exported(plan, "MOTION_SUFFIX", "motionSuffix")),
    motion: plan.motionPrompt("  strong wind.  "),
    sweep: JSON.stringify(exported(sweep, "SWEEP_STYLES", "sweepStyles")),
    safeScene: String(exported(images, "SAFE_SCENE", "safeScene")),
    soften: softened,
    ...historySections,
  };
  const joined = joinGolden(sections);

  return joined;
}

/** Mẫu golden của nhóm pipeline. */
export const PIPELINE_GOLDEN_CASES: GoldenCase[] = [
  {
    name: "pipeline-meta-request-xianxia",
    run: async () => {
      const { metaRequest } = await import(PROMPTS_MODULE);
      const full = metaRequest({ series: XIANXIA_SERIES, chapter: CHAPTER, seo: "tu tiên (90)\ntruyện audio (80)", trends: { titlePatterns: ["mẫu một", "mẫu hai"], thumbnailPatterns: ["mẫu ba"] } });
      const bare = metaRequest({ series: XIANXIA_SERIES, chapter: CHAPTER });

      return joinGolden({ fullSystem: full.system, fullPrompt: full.prompt, bareSystem: bare.system, barePrompt: bare.prompt });
    },
  },
  {
    name: "pipeline-meta-request-life",
    run: async () => {
      const { metaRequest } = await import(PROMPTS_MODULE);
      const publication = { playbook: fixturePlaybook, channel: { name: LIFE_SERIES.title, url: "" } };
      const full = metaRequest({ series: LIFE_SERIES, publication, chapter: CHAPTER, seo: "chuyện đời (90)", trends: { titlePatterns: ["mẫu một"], thumbnailPatterns: [] } });
      const bare = metaRequest({ series: LIFE_SERIES, publication, chapter: CHAPTER });

      return joinGolden({ fullSystem: full.system, fullPrompt: full.prompt, bareSystem: bare.system, barePrompt: bare.prompt });
    },
  },
  {
    name: "pipeline-meta-schemas",
    run: async () => {
      const prompts = await import(PROMPTS_MODULE);
      const compile = await import("../../pipeline/compile");
      const episode = await import("../../pipeline/episode");
      const rethumb = await import("../../pipeline/rethumb");

      return joinGolden({
        meta: schemaText(resolved(prompts.metaSchema)),
        lifeMeta: schemaText(prompts.lifeMetaSchema(fixturePlaybook)),
        compile: schemaText(resolved(compile.metaSchema)),
        episode: schemaText(resolved(episode.episodeSchema)),
        rethumb: schemaText(resolved(rethumb.rethumbSchema)),
      });
    },
  },
  {
    name: "pipeline-scenes",
    run: async () => {
      const prompts = await import(PROMPTS_MODULE);
      const scenes = ["Cảnh một. ".repeat(80), "Cảnh hai."];
      const plain = prompts.scenesRequest(LOOK_A, scenes);
      const life = prompts.scenesRequest(LOOK_B, scenes, true);
      const answer = { scenes: [{ prompt: "p1", action: true, hero: true }, { prompt: "p2", action: false, hero: false }] };
      const planned = await withCapturedAi([answer, answer, answer], async () => [
        await prompts.scenePrompts(LOOK_A, scenes),
        await prompts.scenePrompts(LOOK_B, scenes, true),
      ]);

      const artStyle = String(exported(prompts, "ART_STYLE", "artStyle"));

      return joinGolden({ artStyle, plainSystem: plain.system, plainPrompt: plain.prompt, lifeSystem: life.system, lifePrompt: life.prompt, planned });
    },
  },
  {
    name: "pipeline-character-look",
    run: async () => {
      const prompts = await import(PROMPTS_MODULE);
      const answer = { characterLook: "x" };
      const lookFor = async () => {
        const xianxia = await prompts.characterLookFor(XIANXIA_SERIES);
        const life = await prompts.characterLookFor(LIFE_SERIES);

        return [xianxia, life];
      };
      const captured = await withCapturedAi([answer, answer], lookFor);

      return captured;
    },
  },
  {
    name: "pipeline-image-constants",
    run: imageConstantsGolden,
  },
  {
    name: "pipeline-motion-prompts",
    run: async () => {
      const i2v = await import("../../pipeline/i2v");
      const scenes = [{ prompt: "ảnh ".repeat(100), text: "truyện ".repeat(100) }, { prompt: "p2", text: "t2" }];

      return withCapturedAi([{ motions: ["strong wind", ""] }], () => i2v.motionPrompts(scenes));
    },
  },
  {
    name: "pipeline-headings",
    run: async () => {
      const description = await import("../../pipeline/description");

      return withCapturedAi([{ titles: ["a", "b"] }], () => description.headings([{ start: 0, text: "đoạn một" }, { start: 30, text: "đoạn hai" }]));
    },
  },
  {
    name: "pipeline-voice-cast",
    run: async () => {
      const voice = await import("../../pipeline/voice-cast");
      const script = { narrator: { gender: "female", age: 40 }, characters: [], turns: [{ speaker: "narrator", style: "calm", text: "Tôi kể." }] };

      return withCapturedAi([script, script], () => voice.directScript("Tôi kể một câu chuyện.\n\nĐoạn hai của truyện."));
    },
  },
];
