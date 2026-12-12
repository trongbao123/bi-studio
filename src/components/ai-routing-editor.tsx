"use client";

import {
  ArrowDown,
  Image as ImageIcon,
  ArrowUp,
  Brush,
  KeyRound,
  Plus,
  Route as RouteIcon,
  TrendingUp,
  UserRound,
  X,
} from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import {
  saveAiRoutingAction,
  saveSecretAction,
  testAiAction,
  type ActionState,
} from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Select } from "@/components/ui/select";
import { BrandIcon, type BrandId } from "@/components/brand-icons";
import {
  DEFAULT_MODEL,
  IMAGE_PROVIDERS,
  isCli,
  PROVIDERS,
  TASKS,
  type AiTask,
  type ImageRoute,
  type ProviderId,
  type Routing,
} from "@/lib/ai/routing";
import {
  SECRET_KEYS,
  type SecretKey,
  type SecretStatus,
} from "@/lib/secret-keys";
import type { CliStatus } from "@/lib/ai/cli-status";
import { AiAccounts, aiAccountsHealth, keysHealth, SecretKeyList } from "@/components/ai-accounts";
import { SettingsGroup } from "@/components/settings-group";

/** Key AI trả phí / ít dùng — gom vào mục đóng; các tài khoản đang chạy pipeline nằm trong bảng AiAccounts. */
const UNUSED_AI_KEYS = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GOOGLE_CLOUD_PROJECT"];

const ROUTE_ICON_SIZE = 20;
const GROUP_ICON_SIZE = 22;
const SERVICE_KEYS = SECRET_KEYS.filter((k) => k.group === "service");

const BRAND: Record<string, BrandId> = {
  ...Object.fromEntries(PROVIDERS.map((p) => [p.id, p.brand])),
  cloudflare: "cloudflare",
};

type Option = {
  id: string;
  label: string;
  models: string[];
  placeholder: string;
  note?: string;
};
type Row = { provider: string; model: string };

const TEXT_OPTIONS: Option[] = PROVIDERS.map((p) => ({
  id: p.id,
  label: p.label,
  models: p.models,
  placeholder: p.cli
    ? "model mặc định của gói"
    : DEFAULT_MODEL[p.id]
      ? `mặc định ${DEFAULT_MODEL[p.id]}`
      : "tự chọn (danh sách dự phòng)",
}));
const IMAGE_OPTIONS: Option[] = IMAGE_PROVIDERS.map((p) => ({
  id: p.id,
  label: p.label,
  models: p.models,
  placeholder: `mặc định ${p.models[0]}`,
  note: p.note,
}));

function move<T>(rows: T[], i: number, d: -1 | 1) {
  const j = i + d;
  if (j < 0 || j >= rows.length) return rows;
  const next = [...rows];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Danh sách AI theo thứ tự ưu tiên: chọn hãng, model, đổi thứ tự, xoá, thêm dự phòng. */
function RouteList({
  rows,
  options,
  missing,
  onChange,
  listId,
}: {
  rows: Row[];
  options: Option[];
  missing?: (id: string) => boolean;
  onChange: (rows: Row[]) => void;
  listId: string;
}) {
  return (
    <>
      <ol className="space-y-3">
        {rows.map((r, i) => {
          const opt = options.find((o) => o.id === r.provider)!;
          return (
            <li
              key={i}
              className={`space-y-2.5 rounded-xl border border-border bg-surface-1 p-3 ${missing?.(r.provider) ? "opacity-70" : ""}`}
            >
              <div className="flex items-center gap-2.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/[.05]">
                  {BRAND[r.provider] ? <BrandIcon id={BRAND[r.provider]} size={ROUTE_ICON_SIZE} /> : <ImageIcon size={ROUTE_ICON_SIZE} className="text-accent-2" />}
                </span>
                <Select
                  value={r.provider}
                  aria-label="Hãng AI"
                  onChange={(provider) => onChange(rows.map((x, k) => (k === i ? { provider, model: "" } : x)))}
                  options={options.map((o) => ({ value: o.id, label: o.label }))}
                  className="!min-h-12 !w-full min-w-0 flex-1 !text-base"
                />
              </div>
              {(missing?.(r.provider) || opt.note) && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  {missing?.(r.provider) && <span className="chip chip-warn !text-sm">Chưa có key</span>}
                  {opt.note}
                </p>
              )}
              <input
                list={`${listId}-${opt.id}`}
                value={r.model}
                aria-label="Model"
                placeholder={opt.placeholder}
                onChange={(e) =>
                  onChange(
                    rows.map((x, k) =>
                      k === i ? { ...x, model: e.target.value } : x,
                    ),
                  )
                }
                className="field min-h-12 min-w-0 !text-base"
              />
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => onChange(move(rows, i, -1))} disabled={i === 0} className="btn-secondary flex min-h-11 items-center justify-center" aria-label="Đưa lên">
                  <ArrowUp size={ROUTE_ICON_SIZE} />
                </button>
                <button type="button" onClick={() => onChange(move(rows, i, 1))} disabled={i === rows.length - 1} className="btn-secondary flex min-h-11 items-center justify-center" aria-label="Đưa xuống">
                  <ArrowDown size={ROUTE_ICON_SIZE} />
                </button>
                <button type="button" disabled={rows.length <= 1} onClick={() => onChange(rows.filter((_, k) => k !== i))} className="btn-secondary flex min-h-11 items-center justify-center" aria-label="Xoá">
                  <X size={ROUTE_ICON_SIZE} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length < 6 && (
        <button
          type="button"
          onClick={() =>
            onChange([
              ...rows,
              {
                provider:
                  options.find((o) => !rows.some((r) => r.provider === o.id))
                    ?.id ?? options[0].id,
                model: "",
              },
            ])
          }
          className="btn-secondary flex min-h-12 w-full items-center justify-center gap-1.5 !text-base"
        >
          <Plus size={ROUTE_ICON_SIZE} /> Thêm AI dự phòng
        </button>
      )}
      {options.map((o) => (
        <datalist key={o.id} id={`${listId}-${o.id}`}>
          {o.models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      ))}
    </>
  );
}

type SaveBarProps = { dirty: boolean; saving: boolean; result: ActionState; onSave: () => void };

/** Thanh "Lưu cài đặt" cố định đáy màn hình — chỉ hiện khi có thay đổi hoặc có kết quả lưu. */
function SaveBar({ dirty, saving, result, onSave }: SaveBarProps) {
  if (!dirty && !saving && !result.ok && !result.error) return null;
  return (
    <div className="glass-strong fixed inset-x-4 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-10 mx-auto flex max-w-3xl items-center gap-3 rounded-xl p-3 lg:bottom-4 lg:left-[calc(var(--rail-w)+2.5rem)]">
      <button type="button" disabled={!dirty || saving} onClick={onSave} className="btn-primary min-h-12 shrink-0 !text-base">
        {saving ? "Đang lưu…" : "Lưu cài đặt"}
      </button>
      {result.error && <span className="text-sm text-danger">{result.error}</span>}
      {result.ok && <span className="text-sm text-jade">{result.ok}</span>}
      {!result.ok && !result.error && <span className="text-sm text-muted">Có thay đổi chưa lưu</span>}
    </div>
  );
}

export function AiRoutingEditor({
  initial,
  initialImages,
  available,
  secrets,
  cli,
  push,
  facebook,
}: {
  push: ReactNode;
  facebook: ReactNode;
  initial: Routing;
  initialImages: ImageRoute[];
  available: ProviderId[];
  secrets: SecretStatus[];
  cli: CliStatus;
}) {
  const [routing, setRouting] = useState(initial);
  const [images, setImages] = useState(initialImages);
  const [dirty, setDirty] = useState(false);
  const [result, setResult] = useState<ActionState>({});
  const [saving, start] = useTransition();
  const touch = () => {
    setDirty(true);
    setResult({});
  };

  return (
    <div className="space-y-4 pb-28">
      {push}
      <SettingsGroup
        title="Tài khoản AI"
        icon={<UserRound size={GROUP_ICON_SIZE} aria-hidden="true" />}
        status={aiAccountsHealth(cli, secrets)}
        hint="Các tài khoản đang chạy dây chuyền. Thẻ nào báo lỗi hoặc hết lượt thì bấm nút dưới thẻ để đăng nhập lại."
      >
        <AiAccounts cli={cli} secrets={secrets} />
        <UnusedApiKeys secrets={secrets} routing={routing} />
      </SettingsGroup>
      <SettingsGroup
        title="Key và dịch vụ"
        icon={<KeyRound size={GROUP_ICON_SIZE} aria-hidden="true" />}
        status={keysHealth(SERVICE_KEYS, secrets)}
        hint="Dán key một lần là web và job render trên GitHub dùng được ngay, không cần deploy lại. Key được mã hoá khi lưu và chỉ hiện lại 4 ký tự cuối."
      >
        <SecretKeyList keys={SERVICE_KEYS} secrets={secrets} />
      </SettingsGroup>
      {facebook}
      <SettingsGroup
        title="AI cho từng việc"
        icon={<RouteIcon size={GROUP_ICON_SIZE} aria-hidden="true" />}
        hint="Thứ tự từ trên xuống. AI đầu lỗi, hết tiền hoặc từ chối viết thì tự chuyển AI kế tiếp."
      >
        <div className="grid gap-8 xl:grid-cols-2">
          {TASKS.map((t) => (
            <div key={t.id} className="space-y-3">
              <div>
                <h3 className="text-base font-semibold">{t.label}</h3>
                <p className="text-sm text-muted">{t.note}</p>
              </div>
              <RouteList
                listId={`m-${t.id}`}
                rows={routing[t.id]}
                options={TEXT_OPTIONS}
                missing={(id) => !available.includes(id as ProviderId)}
                onChange={(rows) => {
                  setRouting((r) => ({
                    ...r,
                    [t.id as AiTask]: rows as Routing[AiTask],
                  }));
                  touch();
                }}
              />
            </div>
          ))}
        </div>
      </SettingsGroup>
      <SettingsGroup
        title="Vẽ ảnh cảnh và thumbnail"
        icon={<Brush size={GROUP_ICON_SIZE} aria-hidden="true" />}
        hint="Chạy trong job render trên GitHub nên dùng key ở GitHub Secrets. Chỉ có Cloudflare thì hết quota video chờ hôm sau. Thêm Gemini hoặc GPT Image làm dự phòng thì video không phải chờ, nhưng tính tiền theo ảnh và nét vẽ có thể lệch giữa các cảnh."
      >
        <RouteList
          listId="img"
          rows={images}
          options={IMAGE_OPTIONS}
          onChange={(rows) => {
            setImages(rows as ImageRoute[]);
            touch();
          }}
        />
      </SettingsGroup>

      <SaveBar
        dirty={dirty}
        saving={saving}
        result={result}
        onSave={() =>
          start(async () => {
            const r = await saveAiRoutingAction(routing, images);
            setResult(r);
            if (!r.error) setDirty(false);
          })
        }
      />
    </div>
  );
}

const providerOf = (env: string) => PROVIDERS.find((p) => p.env === env)?.id;


/** API trả phí / ít dùng — đóng sẵn để bảng tài khoản chỉ còn các acc đang chạy pipeline. */
function UnusedApiKeys({ secrets, routing }: { secrets: SecretStatus[]; routing: Routing }) {
  return (
    <details>
      <summary className="flex min-h-12 cursor-pointer items-center text-base text-muted hover:text-foreground">
        API trả theo lượng dùng — đang tắt ({UNUSED_AI_KEYS.length})
      </summary>
      <ul className="mt-3 grid gap-3">
        {SECRET_KEYS.filter((k) => UNUSED_AI_KEYS.includes(k.env)).map((k) => (
          <SecretCard
            key={k.env}
            k={k}
            status={secrets.find((x) => x.env === k.env)!}
            testModel={routing.story.find((r) => r.provider === providerOf(k.env))?.model ?? ""}
          />
        ))}
      </ul>
    </details>
  );
}

const SOURCE: Record<string, [string, string]> = {
  web: ["Đã lưu", "bg-jade/15 text-jade"],
  env: ["Từ biến môi trường", "bg-accent-2/10 text-accent-2"],
};

/** Biểu tượng của ô key: logo hãng nếu có, vidIQ dùng biểu tượng xu hướng, còn lại hình chìa khoá. */
function SecretIcon({ k }: { k: SecretKey }) {
  if (k.brand) return <BrandIcon id={k.brand} size={GROUP_ICON_SIZE} />;
  if (k.env.startsWith("VIDIQ")) return <TrendingUp size={ROUTE_ICON_SIZE} className="text-jade" />;
  return <KeyRound size={ROUTE_ICON_SIZE} />;
}

/** Một ô key: trạng thái (không lộ key), dán key mới, xoá key đã lưu, gọi thử với AI. */
function SecretCard({
  k,
  status,
  testModel,
}: {
  k: SecretKey;
  status: SecretStatus;
  testModel?: string;
}) {
  const [res, setRes] = useState<ActionState>({});
  const [pending, start] = useTransition();
  const provider = providerOf(k.env);
  const tag = status.source ? SOURCE[status.source] : null;
  return (
    <li className="space-y-3 rounded-2xl border border-border bg-surface-1 p-3">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.04]">
          <SecretIcon k={k} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-base font-semibold">{k.label}</p>
          <p className="break-words text-sm text-muted">{k.help}</p>
        </div>
        {tag ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${tag[1]}`}
          >
            {tag[0]} {status.hint}
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-white/[.05] px-2.5 py-1 text-xs text-muted">
            Chưa có
          </span>
        )}
      </div>
      <ActionForm
        action={saveSecretAction.bind(null, k.env)}
        submitLabel="Lưu key"
        variant="secondary"
        className="space-y-3"
        buttonClassName="min-h-12 w-full !text-base"
      >
        <input
          name="value"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={
            status.source ? "Dán key mới để thay" : "Dán key vào đây"
          }
          className="field min-h-12 min-w-0 !text-base"
        />
      </ActionForm>
      <div className="flex flex-wrap gap-2">
        {provider && isCli(provider) && status.source && (
          <span className="text-xs text-muted">
            Chạy trong job GitHub Actions (render, viết chương hằng ngày) —
            không gọi thử từ web được.
          </span>
        )}
        {provider && !isCli(provider) && status.source && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () =>
                setRes(await testAiAction(provider, testModel ?? "")),
              )
            }
            className="btn-secondary min-h-11 !text-base"
          >
            {pending ? "Đang gọi thử…" : "Gọi thử"}
          </button>
        )}
        {status.source === "web" && (
          <ActionForm
            action={saveSecretAction.bind(null, k.env)}
            submitLabel="Xoá key đã lưu"
            variant="secondary"
          >
            <input type="hidden" name="remove" value="1" />
          </ActionForm>
        )}
      </div>
      {res.error && <p className="text-xs text-danger">{res.error}</p>}
      {res.ok && <p className="text-xs text-jade">{res.ok}</p>}
    </li>
  );
}
