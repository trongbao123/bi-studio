import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { LIFE_GENRE, lifeSeeds } from "@/lib/story/life";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptList } from "@/lib/prompts/store";

/**
 * vidIQ qua MCP server chính chủ (https://mcp.vidiq.com/mcp), xác thực bằng API key (Account Settings → MCP).
 * Mỗi lượt gọi trừ credit vidIQ (~5 credit). Mọi lỗi chỉ cảnh báo — thiếu vidIQ thì video vẫn ra như thường.
 * Tên tool không được vidIQ công bố cố định nên tìm theo tên lúc chạy.
 */

type Tool = { name: string; description?: string; inputSchema?: { properties?: Record<string, { type?: string }>; required?: string[] } };

let session: Promise<{ client: Client; tools: Tool[] } | null> | null = null;

function connect() {
  session ??= (async () => {
    const key = process.env.VIDIQ_API_KEY;
    if (!key) return null;
    const client = new Client({ name: "ma-ton-studio", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("https://mcp.vidiq.com/mcp"), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }),
    );
    const { tools } = await client.listTools();
    console.log(`  vidIQ: ${tools.length} tool — ${tools.map((t) => t.name).join(", ")}`);
    return { client, tools: tools as Tool[] };
  })().catch((e) => {
    console.warn("⚠ Không nối được vidIQ:", e instanceof Error ? e.message : e);
    return null;
  });
  return session;
}

const pick = (tools: Tool[], test: (name: string) => boolean) => tools.find((t) => test(t.name.toLowerCase()));

/** Điền tham số chính (từ khóa / tiêu đề) vào đúng tên field trong schema của tool. */
function argsFor(tool: Tool, value: string | string[], prefer: string[]) {
  const props = tool.inputSchema?.properties ?? {};
  const names = Object.keys(props);
  const field = prefer.find((p) => names.includes(p)) ?? tool.inputSchema?.required?.find((r) => props[r]?.type === "string" || props[r]?.type === "array") ?? names[0];
  if (!field) return {};
  const isArray = props[field]?.type === "array";
  return { [field]: isArray ? (Array.isArray(value) ? value : [value]) : Array.isArray(value) ? value[0] : value };
}

function textOf(result: unknown) {
  const content = (result as { content?: { type: string; text?: string }[] }).content ?? [];
  return content
    .flatMap((c) => (c.type === "text" && c.text ? [c.text] : []))
    .join("\n")
    .trim();
}

export type Keyword = { keyword: string; volume: number; competition: number | null; overall: number; monthly: string };

/** Đọc bảng markdown "| keyword | volume | competition | overall | estimatedMonthlySearch | …" của vidiq_keyword_research. */
export function parseKeywordTable(text: string): Keyword[] {
  const out: Keyword[] = [];
  for (const line of text.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 7 || cells[1] === "keyword" || /^-+$/.test(cells[1])) continue;
    const volume = Number(cells[2]);
    const overall = Number(cells[4]);
    if (!cells[1] || !Number.isFinite(volume) || !Number.isFinite(overall)) continue;
    out.push({ keyword: cells[1], volume, competition: Number.isFinite(Number(cells[3])) ? Number(cells[3]) : null, overall, monthly: cells[5] });
  }
  return out;
}

/** Từ khoá nhận diện thể loại trong tên → khoá bộ từ khoá gốc (kiểm theo thứ tự). */
const SEED_RULES: { needle: string; key: PipelinePromptKey }[] = [
  { needle: "huyền", key: PipelinePromptKey.MetaSeedsHuyenHuyen },
  { needle: "ma", key: PipelinePromptKey.MetaSeedsMaDao },
];

/** Từ khóa gốc theo thể loại — người xem tìm "truyện tu tiên", không ai tìm tên truyện mình tự đặt. */
export function genreSeeds(genre: string): string[] {
  if (genre === LIFE_GENRE) return lifeSeeds();

  const lowered = genre.toLowerCase();
  const rule = SEED_RULES.find(({ needle }) => lowered.includes(needle));
  const key = rule?.key ?? PipelinePromptKey.MetaSeedsTienHiep;
  const seeds = promptList(key);

  return seeds;
}

/** Bỏ từ khóa lạc ngách mà vidIQ hay gợi ý kèm (vd "review truyện tranh", "hh vietsub") — người nghe audio không tìm mấy cái đó. */
export const onTopic = (k: string) => !/tranh|review|manga|manhua|anime|vietsub|thuyết minh|phim|game|tiktok/i.test(k);

/**
 * Nghiên cứu từ khóa thật (Việt Nam) cho các từ khóa gốc của thể loại: gộp, bỏ từ khóa không có lượt tìm,
 * xếp theo điểm tổng vidIQ (volume cao + cạnh tranh thấp). ~5 credit/từ khóa gốc.
 */
export async function keywordResearch(seeds: string[]): Promise<{ text: string; keywords: Keyword[] } | null> {
  const s = await connect();
  if (!s || !s.tools.some((t) => t.name === "vidiq_keyword_research")) return null;
  const all = new Map<string, Keyword>();
  for (const seed of seeds) {
    try {
      const res = await s.client.callTool({ name: "vidiq_keyword_research", arguments: { mode: "research", keyword: seed, country: "VN", limit: 25 } });
      if ((res as { isError?: boolean }).isError) throw new Error(textOf(res).slice(0, 200));
      for (const k of parseKeywordTable(textOf(res))) if (k.volume > 0 && onTopic(k.keyword) && !all.has(k.keyword)) all.set(k.keyword, k);
    } catch (e) {
      console.warn(`⚠ vidIQ từ khóa "${seed}" lỗi:`, e instanceof Error ? e.message : e);
    }
  }
  const keywords = [...all.values()].sort((a, b) => b.overall - a.overall).slice(0, 20);
  if (!keywords.length) return null;
  const text = keywords.map((k) => `- "${k.keyword}": điểm ${k.overall}/100, volume ${k.volume}, cạnh tranh ${k.competition ?? "?"}, ~${k.monthly} lượt tìm/tháng`).join("\n");
  return { text, keywords };
}

/** Điểm 0–100 cho từng tiêu đề (cùng thứ tự). Tool chấm 1 tiêu đề/lượt thì gọi lần lượt. null nếu không chấm được. */
export type TitleKind = "long" | "short";

export async function scoreTitles(titles: string[], type: TitleKind = "long"): Promise<(number | null)[] | null> {
  const s = await connect();
  if (!s || process.env.VIDIQ_SCORE_TITLES === "0") return null;
  const tool = pick(s.tools, (n) => n.includes("title") && (n.includes("score") || n.includes("rate") || n.includes("grade")));
  if (!tool) return null;
  const score = (text: string) => {
    const m = text.match(/(?:score|điểm)\D{0,12}(\d{1,3}(?:\.\d+)?)/i) ?? text.match(/\b(\d{1,3}(?:\.\d+)?)\s*(?:\/\s*100|%)/);
    const n = m ? Number(m[1]) : NaN;
    return Number.isFinite(n) && n <= 100 ? n : null;
  };
  const out: (number | null)[] = [];
  for (const t of titles) {
    try {
      // vidiq_score_title bắt buộc `type` (long/short) — thiếu là lỗi validate, trước đây vì vậy luôn trả null.
      const res = await s.client.callTool({ name: tool.name, arguments: { ...argsFor(tool, t, ["title", "titles", "text", "query"]), type } });
      out.push((res as { isError?: boolean }).isError ? null : score(textOf(res)));
    } catch (e) {
      console.warn("⚠ vidIQ chấm tiêu đề lỗi:", e instanceof Error ? e.message : e);
      out.push(null);
    }
  }
  return out.some((x) => x != null) ? out : null;
}

/** Lấy cặp {tiêu đề, điểm} từ kết quả vidiq_generate_titles (JSON nếu có, không thì đọc từng dòng "Tiêu đề — 87"). */
export function parseScoredTitles(text: string): { title: string; score: number | null }[] {
  const out: { title: string; score: number | null }[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    const title = typeof o.title === "string" ? o.title : typeof o.text === "string" ? o.text : null;
    const raw = o.score ?? o.overallScore ?? o.titleScore;
    if (title) out.push({ title: title.trim(), score: typeof raw === "number" ? raw : Number.isFinite(Number(raw)) ? Number(raw) : null });
    else Object.values(o).forEach(walk);
  };
  try {
    walk(JSON.parse(text));
  } catch {
    for (const line of text.split("\n")) {
      const m = line.match(/^\s*(?:\d+[.)]|[-*•])\s*["“]?(.+?)["”]?\s*(?:[—–-]|\(|\|)\s*(?:score|điểm)?\s*:?\s*(\d{1,3})(?:\s*\/\s*100)?\)?\s*$/i);
      if (m) out.push({ title: m[1].replace(/\*\*/g, "").trim(), score: Number(m[2]) });
    }
  }
  return out.filter((x) => x.title.length >= 10 && x.title.length <= 100 && (x.score == null || x.score <= 100));
}

/**
 * vidIQ tự nghĩ tiêu đề kèm điểm (phần "Magic Fill" cho tiêu đề — vidIQ MCP không có Magic Fill mô tả/tag).
 * ~5 credit/lượt. Lỗi / không có tool thì trả [] để pipeline chạy tiếp như thường.
 */
export async function generateTitles(
  title: string,
  description: string,
  more: { previous?: string[]; threshold?: number; type?: TitleKind } = {},
): Promise<{ title: string; score: number | null }[]> {
  const s = await connect();
  if (!s || process.env.VIDIQ_SCORE_TITLES === "0") return [];
  const tool = pick(s.tools, (n) => n.includes("generate") && n.includes("title"));
  if (!tool) return [];
  try {
    const props = tool.inputSchema?.properties ?? {};
    const args: Record<string, unknown> = { title, description: description.slice(0, 2000) };
    if ("numTitles" in props) args.numTitles = 5;
    if ("type" in props) args.type = more.type ?? "long";
    if ("language" in props) args.language = "vi";
    if ("regionCode" in props) args.regionCode = "VN";
    // Vòng sau: báo vidIQ các tiêu đề đã thử để nó nghĩ hướng khác, và chỉ trả tiêu đề đạt ngưỡng điểm.
    if (more.previous?.length && "previousTitles" in props) args.previousTitles = more.previous.slice(0, 20);
    // vidIQ chỉ nhận scoreThreshold ≤ 80 — xin ≥ 80 rồi tự lọc điểm cao hơn.
    if (more.threshold && "scoreThreshold" in props) args.scoreThreshold = Math.min(80, more.threshold);
    const res = await s.client.callTool({ name: tool.name, arguments: args });
    if ((res as { isError?: boolean }).isError) throw new Error(textOf(res).slice(0, 200));
    return parseScoredTitles(textOf(res));
  } catch (e) {
    console.warn("⚠ vidIQ gợi ý tiêu đề lỗi:", e instanceof Error ? e.message : e);
    return [];
  }
}

export type ScoredTitle = { title: string; score: number | null };

/**
 * Chọn tiêu đề điểm vidIQ (CTR) cao nhất; bằng điểm thì giữ phương án đứng trước (AI viết theo khuôn giật tít).
 * KHÔNG gắn từ khóa SEO vào tiêu đề nữa (15/11/2026): tiêu đề giật tít trơn của chủ kênh được 95 — từ khóa để ở mô tả/tag.
 */
export function chooseTitle(all: ScoredTitle[]): ScoredTitle {
  return all.reduce((b, x) => ((x.score ?? -1) > (b.score ?? -1) ? x : b));
}

/**
 * Chọn tiêu đề điểm vidIQ cao nhất, cố đạt `target` (mặc định 90): chấm các phương án AI viết + vidIQ gợi ý,
 * chưa đạt thì xin vidIQ thêm (báo tiêu đề đã thử, đặt ngưỡng điểm), tối đa `rounds` vòng. ~5 credit/lượt gọi.
 */
export async function pickBestTitle(
  options: string[],
  description: string,
  target = 90,
  rounds = 3,
  type: TitleKind = "long",
): Promise<{ best: ScoredTitle; all: ScoredTitle[] } | null> {
  const scores = await scoreTitles(options, type);
  const all: ScoredTitle[] = options.map((t, i) => ({ title: t, score: scores?.[i] ?? null }));
  const top = () => chooseTitle(all);
  for (let i = 0; i < rounds && (top().score ?? 0) < target; i++) {
    const ideas = await generateTitles(top().title, description, i ? { previous: all.map((x) => x.title), threshold: target, type } : { type });
    const fresh = ideas.filter((x) => !all.some((y) => y.title === x.title));
    if (!fresh.length) break;
    all.push(...fresh);
  }
  return all.some((x) => x.score != null) ? { best: top(), all } : null;
}

/** Tên + mô tả các tool vidIQ đang mở (không tốn credit) — để xem có tool kiểu Magic Fill không. */
export async function listVidiqTools() {
  const s = await connect();
  return (s?.tools ?? []).map((t) => ({ name: t.name, description: (t.description ?? "").replace(/\s+/g, " ").slice(0, 200), args: Object.keys(t.inputSchema?.properties ?? {}) }));
}

export async function closeVidiq() {
  const s = await session?.catch(() => null);
  await s?.client.close().catch(() => {});
  session = null;
}

/** Gọi thẳng 1 tool vidIQ theo tên, trả văn bản (dùng cho chẩn đoán / tool có schema rõ). */
export async function callVidiq(name: string, args: Record<string, unknown>): Promise<string | null> {
  const s = await connect();
  if (!s) return null;
  const res = await s.client.callTool({ name, arguments: args });
  const text = textOf(res);
  if ((res as { isError?: boolean }).isError) throw new Error(text.slice(0, 300));
  return text;
}

/** JSON schema đầu vào của 1 tool vidIQ (chẩn đoán). */
export async function vidiqSchema(name: string) {
  const s = await connect();
  return s?.tools.find((t) => t.name === name)?.inputSchema ?? null;
}

/** Điểm 0–100 từ kết quả vidiq_score_thumbnail: JSON `{"score":67}` (có thể lồng) hoặc câu chữ "score: 67". Không đọc được → null. */
export function parseThumbScore(text: string): number | null {
  const valid = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null);
  const find = (v: unknown): number | null => {
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    const direct = valid(typeof o.score === "string" ? Number(o.score) : o.score) ?? valid(o.overallScore);
    if (direct != null) return direct;
    for (const x of Object.values(o)) {
      const n = find(x);
      if (n != null) return n;
    }
    return null;
  };
  try {
    return find(JSON.parse(text));
  } catch {
    const m = text.match(/(?:score|điểm)\D{0,12}(\d{1,3}(?:\.\d+)?)/i);
    return m ? valid(Number(m[1])) : null;
  }
}

type SchemaProp = { type?: string | string[]; anyOf?: SchemaProp[]; oneOf?: SchemaProp[]; properties?: Record<string, unknown> };

/**
 * Tham số cho vidiq_score_thumbnail theo schema thật: `image` nhận chuỗi URL thì đưa URL; chỉ nhận object thì `{ url }`.
 * `title` chỉ gửi khi schema có field đó.
 */
export function thumbScoreArgs(schema: { properties?: Record<string, unknown> } | null, o: { videoId: string; title: string; imageUrl: string }) {
  const props = schema?.properties ?? {};
  const image = props.image as SchemaProp | undefined;
  const variants = [image, ...(image?.anyOf ?? []), ...(image?.oneOf ?? [])].flatMap((v) => (v ? [v.type].flat() : []));
  const acceptsString = !image || variants.includes("string") || variants.every((t) => t == null);
  return {
    videoId: o.videoId,
    ...("title" in props ? { title: o.title } : {}),
    image: acceptsString ? o.imageUrl : { url: o.imageUrl },
  };
}

/** Chấm 1 thumbnail bằng vidIQ (URL ảnh phải truy cập được từ ngoài). Mọi lỗi → null + cảnh báo; không ném. */
export async function scoreThumbnail(o: { videoId: string; title: string; imageUrl?: string }): Promise<number | null> {
  try {
    const schema = await vidiqSchema("vidiq_score_thumbnail");
    if (!schema) return null;
    // Không có imageUrl → vidIQ chấm thumbnail ĐANG đặt trên YouTube (vidIQ không nhận ảnh từ host khác như GitHub).
    const args = o.imageUrl ? thumbScoreArgs(schema as { properties?: Record<string, unknown> }, { ...o, imageUrl: o.imageUrl }) : { videoId: o.videoId, title: o.title };
    const text = await callVidiq("vidiq_score_thumbnail", args);
    return text ? parseThumbScore(text) : null;
  } catch (e) {
    console.warn("⚠ vidIQ chấm thumbnail lỗi:", e instanceof Error ? e.message : e);
    return null;
  }
}
