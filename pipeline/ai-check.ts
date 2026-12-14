// Gọi thử từng gói AI qua CLI (Claude Pro / ChatGPT Plus / Gemini) với câu hỏi ngắn; in kết quả và ghi trạng thái vào DB
// để trang Cài đặt AI hiện "đã kết nối". Chạy bởi workflow ai-check (scripts/ai-login.mjs tự kích hoạt sau khi lưu đăng nhập).
import { z } from "zod";
import { availableProviders, canRun, providerFor } from "@/lib/ai";
import { claudeCredentials, CliProvider, cliReady, codexImage } from "@/lib/ai/cli";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { callVidiq, closeVidiq, vidiqSchema } from "./vidiq";
import { saveCliStatus, type CliStatus } from "@/lib/ai/cli-status";
import { isCli, PROVIDERS } from "@/lib/ai/routing";
import { loadSecrets, saveSecret } from "@/lib/secrets";
import { loadPromptPack } from "@/lib/prompts/store";

/**
 * Thử vẽ 1 ảnh bằng acc Plus (CODEX_TEXT_AUTH_JSON) để biết gói Plus còn lượt vẽ riêng khi acc Pro hết; chỉ in log.
 * Token làm mới được lưu lại đúng secret của acc Plus — không lưu thì refresh token cũ bị vô hiệu, gãy việc chữ.
 */
async function probePlusImage(): Promise<void> {
  const plusAuth = process.env.CODEX_TEXT_AUTH_JSON;
  if (!plusAuth || !cliReady("codex")) return;
  const startedAt = Date.now();
  try {
    const plusImage = await codexImage(plusAuth, "a small red lotus on dark water, 3D render", "1:1", (fresh) => saveSecret("CODEX_TEXT_AUTH_JSON", fresh));
    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`✓ Codex Plus vẽ ảnh: ${plusImage.length} bytes (${seconds}s)`);
  } catch (plusError) {
    const reason = plusError instanceof Error ? plusError.message : String(plusError);
    console.log(`✗ Codex Plus vẽ ảnh: ${reason}`);
  }
}

async function main() {
  await loadSecrets(true);
  await loadPromptPack();
  const have = availableProviders();
  const status: CliStatus = {};
  const at = new Date().toISOString();
  let failed = 0;
  for (const p of PROVIDERS.filter((x) => isCli(x.id))) {
    if (!have.includes(p.id)) {
      console.log(`– ${p.label}: chưa kết nối`);
      continue;
    }
    if (!canRun(p.id)) {
      console.log(`✗ ${p.label}: máy này không có CLI "${p.cli}"`);
      status[p.id] = { ok: false, error: `không có CLI ${p.cli}`, at };
      failed++;
      continue;
    }
    // Chẩn đoán kết nối: gọi model mặc định của gói, không qua router nên không thuộc job nào.
    const ai = providerFor({ provider: p.id, model: "" });
    const started = Date.now();
    try {
      const out = await ai.generateJson({
        system: "Bạn là trợ lý ngắn gọn.",
        prompt: "Kiểm tra kết nối: đặt ok=true và viết 1 câu chào tiếng Việt vào greeting.",
        schema: z.object({ ok: z.boolean(), greeting: z.string() }),
        tier: "cheap",
      });
      console.log(`✓ ${p.label}: ${ai.lastModel} — "${out.greeting}" (${((Date.now() - started) / 1000).toFixed(1)}s)`);
      status[p.id] = { ok: true, model: ai.lastModel, at };
    } catch (e) {
      failed++;
      const error = e instanceof Error ? e.message : String(e);
      console.log(`✗ ${p.label}: ${error}`);
      status[p.id] = { ok: false, error: error.slice(0, 300), at };
    }
  }
  // Thử riêng từng acc Claude (job thật tự chuyển acc nên lượt thử chung ở trên không cho biết acc nào còn sống).
  const claudeCred = process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim();
  if (claudeCred && status["claude-cli"] && canRun("claude-cli")) {
    const accounts: { ok: boolean; error?: string }[] = [];
    for (const [index, cred] of claudeCredentials(claudeCred).entries()) {
      try {
        await new CliProvider("claude", cred, "haiku").probe({ system: "Trả lời 1 từ.", prompt: "Viết: ok" });
        accounts.push({ ok: true });
      } catch (e) {
        accounts.push({ ok: false, error: e instanceof QuotaExhaustedError ? "hết lượt" : (e instanceof Error ? e.message : String(e)).slice(0, 120) });
      }
      console.log(`  Claude acc ${index + 1}: ${accounts[index].ok ? "✓" : `✗ ${accounts[index].error}`}`);
    }
    status["claude-cli"].accounts = accounts;
  }
  // Thử vẽ 1 ảnh bằng Codex (gói Pro — acc chỉ dùng vẽ) — xác nhận công cụ vẽ chạy được trên máy này.
  if (process.env.CODEX_AUTH_JSON && cliReady("codex")) {
    const started = Date.now();
    try {
      const img = await codexImage(process.env.CODEX_AUTH_JSON, "a small red lotus on dark water, 3D render", "1:1");
      console.log(`✓ Codex vẽ ảnh: ${img.length} bytes (${((Date.now() - started) / 1000).toFixed(1)}s)`);
      status["codex-image"] = { ok: true, model: "gpt-image (gói Pro)", at };
    } catch (e) {
      failed++;
      console.log(`✗ Codex vẽ ảnh: ${e instanceof Error ? e.message : e}`);
      status["codex-image"] = { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 300), at };
    }
  }
  await probePlusImage();
  // Chẩn đoán vidIQ: tool đang mở + kết quả thật cho từ khóa thể loại (in ra log, không ảnh hưởng exit code).
  if (process.env.VIDIQ_API_KEY && process.env.VIDIQ_DEBUG !== "0") {
    for (const n of ["vidiq_score_title", "vidiq_score_thumbnail", "vidiq_generate_titles", "vidiq_keyword_research"]) console.log(`  SCHEMA ${n}: ${JSON.stringify(await vidiqSchema(n)).slice(0, 1500)}`);
    const t = "Truyện tu tiên: Thiếu niên nuốt xác thần, một đao chém cả tông môn | Thần Ma Táng Cổ Chương 3";
    for (const args of [{ title: t }, { title: t, type: "long", userGoal: "score title for a Vietnamese xianxia audio story channel" }]) {
      try {
        console.log(`  SCORE ${JSON.stringify(args)}:\n${(await callVidiq("vidiq_score_title", args))?.slice(0, 1500)}`);
      } catch (e) {
        console.log(`  SCORE lỗi: ${e instanceof Error ? e.message : e}`);
      }
    }
    await closeVidiq();
  }
  await saveCliStatus(status);
  process.exit(failed ? 1 : 0);
}

main();
