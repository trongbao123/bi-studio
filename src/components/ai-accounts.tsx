"use client";
import { ChevronDown, KeyRound } from "lucide-react";
import { useState } from "react";
import { saveSecretAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { BrandIcon, type BrandId } from "@/components/brand-icons";
import { CopyButton } from "@/components/copy-button";
import type { CliCheck, CliStatus } from "@/lib/ai/cli-status";
import type { SecretKey, SecretStatus } from "@/lib/secret-keys";

/** Trạng thái một tài khoản: lấy từ lần gọi thử thật (ai-check) hoặc từ key đã lưu trên web. */
type Health = { tone: "ok" | "warn" | "bad" | "idle"; label: string; detail: string };

/** Cách nạp lại đăng nhập: dán key trên web, hoặc chạy lệnh trên máy (token nằm ở GitHub Secrets). */
type Login = { kind: "web"; env: string } | { kind: "cmd"; cmd: string };

type Account = { id: string; name: string; brand?: BrandId; work: string; health: Health; login: Login };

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

const TONE: Record<Health["tone"], string> = {
  ok: "bg-jade/15 text-jade",
  warn: "bg-amber-400/15 text-amber-300",
  bad: "bg-danger/15 text-danger",
  idle: "bg-white/[.05] text-muted",
};

/** Danh sách tài khoản AI đang chạy pipeline — mỗi dòng: làm việc gì, còn chạy không, nạp lại thế nào. */
export function AiAccounts({ cli, secrets }: { cli: CliStatus; secrets: SecretStatus[] }) {
  const secret = (env: string) => secrets.find((s) => s.env === env);
  const accounts: Account[] = [
    { id: "claude-1", name: "Claude · acc 1", brand: "claude", work: "Dàn ý, đạo diễn, dựng phim, viết dự phòng", health: claudeAccount(cli["claude-cli"], 0), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs claude" } },
    { id: "claude-2", name: "Claude · acc 2", brand: "claude", work: "Tự thay acc 1 khi acc 1 hết lượt", health: claudeAccount(cli["claude-cli"], 1), login: { kind: "cmd", cmd: "npx @anthropic-ai/claude-code@2.1.311 setup-token && gh secret set CLAUDE_CODE_OAUTH_TOKEN_2" } },
    { id: "gemini", name: "Gemini · Antigravity", brand: "gemini", work: "Viết truyện (chính), QC, phân tích, nhạc", health: fromCheck(cli["gemini-cli"]), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs gemini" } },
    { id: "codex-text", name: "ChatGPT · gói Plus", brand: "openai", work: "Chấm truyện, SEO, dự phòng việc chữ", health: fromCheck(cli["codex-cli"]), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs codex-text" } },
    { id: "codex-image", name: "ChatGPT · gói Pro", brand: "openai", work: "Vẽ ảnh (chính) — chỉ vẽ", health: fromCheck(cli["codex-image"]), login: { kind: "cmd", cmd: "node scripts/ai-login.mjs codex" } },
    { id: "grok", name: "Grok · SuperGrok", work: "Vẽ ảnh dự phòng, tìm lý do video nổi", health: fromSecret(secret("GROK_AUTH_JSON")), login: { kind: "web", env: "GROK_AUTH_JSON" } },
    { id: "gemini-api", name: "Gemini API", brand: "gemini", work: "Giọng đọc cảm xúc (dự phòng)", health: fromSecret(secret("GEMINI_API_KEY")), login: { kind: "web", env: "GEMINI_API_KEY" } },
    { id: "openrouter", name: "OpenRouter · free", brand: "gemini", work: "Viết truyện dự phòng cuối", health: fromSecret(secret("OPENROUTER_API_KEY")), login: { kind: "web", env: "OPENROUTER_API_KEY" } },
  ];
  return (
    <ul className="glass divide-y divide-white/[.06] overflow-hidden rounded-2xl">
      {accounts.map((a) => (
        <AccountRow key={a.id} account={a} />
      ))}
    </ul>
  );
}

/** Key dịch vụ (vidIQ, Cloudflare, YouTube…) cùng kiểu dòng gọn với bảng tài khoản. */
export function SecretKeyList({ keys, secrets }: { keys: SecretKey[]; secrets: SecretStatus[] }) {
  return (
    <ul className="glass divide-y divide-white/[.06] overflow-hidden rounded-2xl">
      {keys.map((k) => (
        <AccountRow
          key={k.env}
          account={{ id: k.env, name: k.label, brand: k.brand, work: k.help, health: fromSecret(secrets.find((s) => s.env === k.env)), login: { kind: "web", env: k.env } }}
        />
      ))}
    </ul>
  );
}

function AccountRow({ account: a }: { account: Account }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[2.25rem_minmax(0,14rem)_minmax(0,1fr)_7rem_auto]">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/[.04]">
          {a.brand ? <BrandIcon id={a.brand} size={20} /> : <KeyRound size={18} />}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{a.name}</p>
          <p className="truncate text-xs text-muted md:hidden">{a.work}</p>
        </div>
        <div className="hidden min-w-0 md:block">
          <p className="truncate text-sm">{a.work}</p>
          <p className="truncate text-xs text-muted" title={a.health.detail}>{a.health.detail}</p>
        </div>
        <span className={`justify-self-start rounded-full px-2.5 py-1 text-xs ${TONE[a.health.tone]}`}>{a.health.label}</span>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn-secondary inline-flex items-center gap-1 whitespace-nowrap col-start-3 row-start-1 !px-2.5 !py-1.5 text-xs md:col-start-auto md:row-start-auto">
          {a.login.kind === "web" ? "Đổi key" : "Đăng nhập lại"}
          <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="border-t border-white/[.04] bg-white/[.02] px-4 py-3 md:pl-16">
          {a.login.kind === "web" ? (
            <ActionForm action={saveSecretAction.bind(null, a.login.env)} submitLabel="Lưu" variant="secondary" className="flex flex-wrap items-center gap-2">
              <input name="value" type="password" autoComplete="off" spellCheck={false} placeholder="Dán key mới" className="field min-w-0 flex-1 basis-48" />
            </ActionForm>
          ) : (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
              Chạy trên máy bạn (token lưu ở GitHub Secrets, web không đọc được):
              <code className="rounded bg-white/[.06] px-1.5 py-0.5 text-foreground">{a.login.cmd}</code>
              <CopyButton text={a.login.cmd} label="Copy" />
            </p>
          )}
        </div>
      )}
    </li>
  );
}
