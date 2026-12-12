"use client";
import { ChevronDown, KeyRound } from "lucide-react";
import { useState } from "react";
import { saveSecretAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { BrandIcon, type BrandId } from "@/components/brand-icons";
import { CopyButton } from "@/components/copy-button";
import type { CliCheck, CliStatus } from "@/lib/ai/cli-status";
import { summarizeHealth } from "@/lib/settings-status";
import type { SecretKey, SecretStatus } from "@/lib/secret-keys";

/** Trạng thái một tài khoản: lấy từ lần gọi thử thật (ai-check) hoặc từ key đã lưu trên web. */
type Health = { tone: "ok" | "warn" | "bad" | "idle"; label: string; detail: string };

/** Cách nạp lại đăng nhập: dán key trên web, hoặc chạy lệnh trên máy (token nằm ở GitHub Secrets). */
type Login = { kind: "web"; env: string } | { kind: "cmd"; cmd: string };

type Account = { id: string; name: string; brand?: BrandId; work: string; health: Health; login: Login };

const ROW_ICON_SIZE = 22;
const KEY_ICON_SIZE = 20;
const CHEVRON_SIZE = 18;

const when = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

function fromCheck(check: CliCheck | undefined, model?: string): Health {
  if (!check) return { tone: "idle", label: "Chưa thử", detail: "Chạy workflow ai-check để gọi thử" };
  if (check.ok) return { tone: "ok", label: "Chạy được", detail: `${model ?? check.model ?? "model mặc định"} · thử lúc ${when(check.at)}` };
  const quota = /hết lượt|quota|429|exhaust/i.test(check.error ?? "");
  return { tone: quota ? "warn" : "bad", label: quota ? "Hết lượt" : "Lỗi", detail: `${(check.error ?? "lỗi").slice(0, 90)} · ${when(check.at)}` };
}

function claudeAccount(check: CliCheck | undefined, index: number): Health {
  const account = check?.accounts?.[index];
  if (!check || (!account && index > 0)) return { tone: "idle", label: "Chưa thử", detail: "ai-check chưa thử riêng tài khoản này" };
  if (!account) return fromCheck(check);
  if (account.ok) return { tone: "ok", label: "Chạy được", detail: `thử lúc ${when(check.at)}` };
  const quota = account.error === "hết lượt";
  return { tone: quota ? "warn" : "bad", label: quota ? "Hết lượt" : "Lỗi", detail: `${quota ? "job tự chuyển acc còn lượt" : account.error} · ${when(check.at)}` };
}

function fromSecret(status: SecretStatus | undefined): Health {
  if (!status?.source) return { tone: "idle", label: "Chưa có key", detail: "Dán key để bật" };
  return { tone: "ok", label: "Đã có key", detail: `${status.source === "web" ? "lưu trên web" : "biến môi trường"} · …${status.hint ?? ""}` };
}

const CHIP: Record<Health["tone"], string> = { ok: "chip-ok", warn: "chip-warn", bad: "chip-bad", idle: "chip-idle" };

/** Tình trạng gộp của các tài khoản AI đang chạy pipeline — hiện ngay trên tiêu đề nhóm. */
export function aiAccountsHealth(cli: CliStatus, secrets: SecretStatus[]) {
  return summarizeHealth(buildAccounts(cli, secrets).map((a) => a.health.tone));
}

function buildAccounts(cli: CliStatus, secrets: SecretStatus[]): Account[] {
  const secret = (env: string) => secrets.find((s) => s.env === env);
  return [
    { id: "claude-1", name: "Claude · acc 1", brand: "claude", work: "Dàn ý, đạo diễn, dựng phim, viết dự phòng", health: claudeAccount(cli["claude-cli"], 0), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs claude" } },
    { id: "claude-2", name: "Claude · acc 2", brand: "claude", work: "Tự thay acc 1 khi acc 1 hết lượt", health: claudeAccount(cli["claude-cli"], 1), login: { kind: "cmd", cmd: "npx @anthropic-ai/claude-code@2.1.311 setup-token && gh secret set CLAUDE_CODE_OAUTH_TOKEN_2" } },
    { id: "gemini", name: "Gemini · Antigravity", brand: "gemini", work: "Viết truyện (chính), QC, phân tích, nhạc", health: fromCheck(cli["gemini-cli"]), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs gemini" } },
    { id: "codex-text", name: "ChatGPT · gói Plus", brand: "openai", work: "Chấm truyện, SEO, dự phòng việc chữ", health: fromCheck(cli["codex-cli"]), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs codex-text" } },
    { id: "codex-image", name: "ChatGPT · gói Pro", brand: "openai", work: "Vẽ ảnh (chính) — chỉ vẽ", health: fromCheck(cli["codex-image"]), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs codex" } },
    { id: "grok", name: "Grok · SuperGrok", work: "Tìm lý do video nổi (không vẽ ảnh)", health: fromSecret(secret("GROK_AUTH_JSON")), login: { kind: "web", env: "GROK_AUTH_JSON" } },
    { id: "gemini-api", name: "Gemini API", brand: "gemini", work: "Giọng đọc cảm xúc (dự phòng)", health: fromSecret(secret("GEMINI_API_KEY")), login: { kind: "web", env: "GEMINI_API_KEY" } },
    { id: "openrouter", name: "OpenRouter · free", brand: "gemini", work: "Viết truyện dự phòng cuối", health: fromSecret(secret("OPENROUTER_API_KEY")), login: { kind: "web", env: "OPENROUTER_API_KEY" } },
  ];
}

/** Danh sách tài khoản AI đang chạy pipeline — mỗi thẻ: làm việc gì, còn chạy không, nạp lại thế nào. */
export function AiAccounts({ cli, secrets }: { cli: CliStatus; secrets: SecretStatus[] }) {
  return (
    <ul className="space-y-3">
      {buildAccounts(cli, secrets).map((a) => (
        <AccountRow key={a.id} account={a} />
      ))}
    </ul>
  );
}

/** Key dịch vụ (vidIQ, Cloudflare, YouTube…) cùng kiểu dòng gọn với bảng tài khoản. */
export function SecretKeyList({ keys, secrets }: { keys: SecretKey[]; secrets: SecretStatus[] }) {
  return (
    <ul className="space-y-3">
      {keys.map((k) => (
        <AccountRow
          key={k.env}
          account={{ id: k.env, name: k.label, brand: k.brand, work: k.help, health: fromSecret(secrets.find((s) => s.env === k.env)), login: { kind: "web", env: k.env } }}
        />
      ))}
    </ul>
  );
}

/** Tình trạng gộp của một nhóm key: key nào đã có thì tính là chạy được. */
export function keysHealth(keys: SecretKey[], secrets: SecretStatus[]) {
  return summarizeHealth(keys.map((k) => fromSecret(secrets.find((s) => s.env === k.env)).tone));
}

function AccountRow({ account: a }: { account: Account }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-2xl border border-border bg-surface-1">
      <div className="flex items-center gap-3 px-3 pt-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[.05]">
          {a.brand ? <BrandIcon id={a.brand} size={ROW_ICON_SIZE} /> : <KeyRound size={KEY_ICON_SIZE} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-base font-semibold leading-snug">{a.name}</p>
          <span className={`chip ${CHIP[a.health.tone]} mt-1 !text-sm`}>{a.health.label}</span>
        </div>
      </div>
      <p className="px-3 pt-2 text-base leading-snug">{a.work}</p>
      <p className="break-words px-3 text-sm text-muted">{a.health.detail}</p>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn-secondary m-3 mt-2 flex min-h-12 w-[calc(100%-1.5rem)] items-center justify-center gap-1.5 !text-base">
        {a.login.kind === "web" ? "Đổi key" : "Đăng nhập lại"}
        <ChevronDown size={CHEVRON_SIZE} aria-hidden="true" className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-border px-3 py-3">
          {a.login.kind === "web" ? (
            <ActionForm action={saveSecretAction.bind(null, a.login.env)} submitLabel="Lưu key" variant="secondary" className="space-y-3" buttonClassName="min-h-12 w-full !text-base">
              <input name="value" type="password" autoComplete="off" spellCheck={false} placeholder="Dán key mới" aria-label={`Key mới cho ${a.name}`} className="field min-h-12 w-full min-w-0 !text-base" />
            </ActionForm>
          ) : (
            <div className="space-y-2 text-sm text-muted">
              <p>Chạy lệnh này trên máy bạn (token lưu ở GitHub Secrets, web không đọc được):</p>
              <code className="block break-all rounded-lg bg-white/[.06] p-2.5 text-foreground">{a.login.cmd}</code>
              <CopyButton text={a.login.cmd} label="Copy lệnh" />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
