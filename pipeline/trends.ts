import { loadSecrets } from "@/lib/secrets";
import { textProvider } from "@/lib/ai";
import { buildTrendsPrompt, insightsSchema, loadTrends, parseVideos, saveTrends, scannedWithin, type TrendChannel, type TrendVideo } from "@/lib/trends";
import { callVidiq, closeVidiq, vidiqSchema } from "./vidiq";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Từ khóa gốc của ngách — người xem tìm đúng các cụm này. */
/** Từ khoá quét + vai chuyên gia tóm tắt, theo kênh (trước 7/12/2026 chỉ có bộ tu tiên cho kênh cũ). */
const CHANNEL_TRENDS: Record<TrendChannel, { seeds: string[]; expert: PipelinePromptKey }> = {
  "chuyen-doi": {
    seeds: ["chuyện đời", "câu chuyện cảm động", "truyện đời thường"],
    expert: PipelinePromptKey.MetaTrendsExpertLife,
  },
  "lich-su": {
    seeds: ["lịch sử Việt Nam", "kể chuyện lịch sử", "trận đánh lịch sử"],
    expert: PipelinePromptKey.MetaTrendsExpertHistory,
  },
};
const WINDOW_DAYS = 30;
const PER_CALL = 15;

type Schema = { properties?: Record<string, { enum?: unknown[] }> } | null;

/** Chỉ giữ tham số mà tool thật sự có (và giá trị nằm trong enum nếu có) — sai tên tham số thì bỏ chứ không làm lỗi cả lượt. */
export function fitArgs(schema: Schema, args: Record<string, unknown>) {
  const props = schema?.properties;
  if (!props) return args;
  return Object.fromEntries(Object.entries(args).filter(([k, v]) => k in props && (!props[k].enum || props[k].enum.includes(v))));
}

/** Gọi 1 tool vidIQ; lỗi chỉ cảnh báo, trả null. */
async function call(name: string, args: Record<string, unknown>) {
  try {
    const out = await callVidiq(name, fitArgs((await vidiqSchema(name)) as Schema, args));
    // Log đầu kết quả để chỉnh parser khi vidIQ đổi định dạng.
    console.log(`  vidIQ ${name}: ${(out ?? "").replace(/\s+/g, " ").slice(0, 300)}`);
    return out;
  } catch (e) {
    console.warn(`⚠ vidIQ ${name} lỗi:`, e instanceof Error ? e.message : e);
    return null;
  }
}

const dedupe = (list: TrendVideo[]) => [...new Map(list.map((v) => [v.url ?? v.title, v])).values()];

/**
 * Quét xu hướng của MỘT kênh theo bộ từ khoá riêng (~9 lượt vidIQ, ~45 credit), nhờ AI tóm thành insight và lưu app_settings "trends:<kênh>".
 * Dùng cho tiêu đề/thumbnail ở bước SEO và dàn ý chương. Không có vidIQ hoặc mọi tool lỗi thì không ghi gì.
 */
export async function scanTrends(channel: TrendChannel) {
  const { seeds: SEEDS, expert: expertKey } = CHANNEL_TRENDS[channel];
  // Key vidIQ lưu mã hoá trong DB (Cài đặt AI) — chạy riêng bằng CLI thì phải nạp, không thì vidIQ im lặng trả rỗng.
  await loadSecrets(true);
  // vidIQ nhận ngày dạng YYYY-MM-DD (ISO đầy đủ có giờ bị từ chối).
  const after = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const trending: TrendVideo[] = [];
  const outliers: TrendVideo[] = [];
  const texts: { label: string; text: string }[] = [];

  for (const seed of SEEDS) {
    const t = await call("vidiq_trending_videos", { titleQuery: seed, videoFormat: "long", channelCountry: "VN", videoTitleLanguage: "vi", videoPublishedAfter: after, sortBy: "vph", limit: PER_CALL });
    if (t) trending.push(...parseVideos(t));
    // vidiq_outliers không hỗ trợ tiếng Việt (tự chuyển sang tìm tiếng Anh) → bỏ cho đỡ tốn credit.
  }
  const [rising, questions, comments] = await Promise.all([
    call("vidiq_keyword_research", { mode: "rising", niche: "truyện audio tu tiên tiên hiệp", country: "VN", limit: 20 }),
    call("vidiq_keyword_research", { mode: "questions", keyword: SEEDS[0], country: "VN", limit: 20 }),
    // comment_insights chạy nền (phải poll job) — tạm bỏ.
    Promise.resolve(null),
  ]);
  if (rising) texts.push({ label: "Từ khóa đang lên", text: rising });
  if (questions) texts.push({ label: "Câu hỏi người xem hay tìm", text: questions });
  if (comments) texts.push({ label: "Bình luận / khán giả muốn gì", text: comments });
  await closeVidiq();

  const raw = { trending: dedupe(trending), outliers: dedupe(outliers) };
  if (!raw.trending.length && !raw.outliers.length && !texts.length) {
    console.warn("⚠ Không lấy được dữ liệu xu hướng từ vidIQ — bỏ qua.");
    return;
  }

  const prev = await loadTrends(channel);
  let insights = null;
  try {
    const trendsPrompt = buildTrendsPrompt({ ...raw, texts });
    const expert = promptText(expertKey);
    const system = promptText(PipelinePromptKey.MetaTrendsSystem, { expert });
    const prompt = promptText(PipelinePromptKey.MetaTrendsUser, { windowDays: String(WINDOW_DAYS), trendsPrompt });
    insights = await textProvider().generateJson({ system, prompt, schema: insightsSchema, temperature: 0.4, tier: "cheap", job: "trend-analyst" });
  } catch (e) {
    console.warn("⚠ AI tóm tắt xu hướng lỗi:", e instanceof Error ? e.message : e);
  }
  // AI lỗi: giữ insight cũ, vẫn lưu dữ liệu thô mới (và scannedAt để không quét lại tốn credit trong ngày).
  await saveTrends({ scannedAt: new Date().toISOString(), raw, insights: insights ?? prev?.insights ?? null }, channel);
  console.log(`✔ Quét xu hướng (${channel}): ${raw.trending.length} trending, ${raw.outliers.length} outlier${insights ? ", đã tóm tắt" : ", chưa tóm tắt được"}`);
}

/** Đã quét trong 24 giờ qua chưa — job daily chạy 3 tiếng/lần nên chỉ quét khi quá hạn. */
export async function trendsScannedToday(channel: TrendChannel) {
  return scannedWithin(await loadTrends(channel), 1);
}
