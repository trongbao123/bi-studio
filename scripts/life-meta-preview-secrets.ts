import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

/** Chỉ chuyển access token của phiên local vào thư mục tạm của CLI. */
const localAuthSchema = z.object({
  tokens: z.object({ access_token: z.string().min(1) }).passthrough(),
}).passthrough();

/** Lấy access token hiện có, không chuyển quyền làm mới sang thư mục tạm. */
function accessOnlyCredential(raw: string): string {
  const credential = localAuthSchema.parse(JSON.parse(raw));
  const tokens = { ...credential.tokens, refresh_token: "" };

  return JSON.stringify({ ...credential, tokens });
}

/** Đọc phiên local cho worker vẽ khi máy đã đăng nhập Codex. */
export async function loadSecrets(): Promise<void> {
  if (process.env.CODEX_TEXT_AUTH_JSON) {
    process.env.CODEX_TEXT_AUTH_JSON = accessOnlyCredential(process.env.CODEX_TEXT_AUTH_JSON);
  }
  if (process.env.CODEX_AUTH_JSON) {
    process.env.CODEX_AUTH_JSON = accessOnlyCredential(process.env.CODEX_AUTH_JSON);
    return;
  }

  const filename = path.join(process.env.CODEX_HOME ?? path.join(homedir(), ".codex"), "auth.json");
  try {
    const credentialJson = await readFile(filename, "utf8");
    process.env.CODEX_AUTH_JSON = accessOnlyCredential(credentialJson);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }

    console.warn("Preview chưa có phiên Codex local để vẽ.");
  }
}

/** Từ chối lưu thông tin đăng nhập qua các callback làm mới của router. */
export function saveSecret(): never {
  throw new Error("Preview chỉ sử dụng phiên đăng nhập local.");
}
