import { touchBrowserSeen } from "@/lib/browser-presence";
import { ensurePromptPack } from "@/lib/prompts/store";
import { claimNextWebWrite } from "@/lib/story/web-writer";

/**
 * Extension (trong Chrome đã đăng nhập Studio) xin một chương cần viết; proxy đã kiểm phiên.
 * @returns việc viết, hoặc `{ job: null }` khi hết chương
 */
export async function POST(): Promise<Response> {
  await touchBrowserSeen(new Date());
  await ensurePromptPack();
  const job = await claimNextWebWrite();

  return Response.json({ job });
}
