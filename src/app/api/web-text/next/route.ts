import { touchBrowserSeen } from "@/lib/browser-presence";
import { ensurePromptPack } from "@/lib/prompts/store";
import { claimNextWebText } from "@/lib/web-text/queue";

const STATUS_SERVER_ERROR = 500;

/**
 * Extension xin việc chữ kế tiếp; proxy đã kiểm phiên.
 * @returns `{ job }`, job null khi hết việc hoặc công tắc tắt
 */
export async function POST(): Promise<Response> {
  try {
    await touchBrowserSeen(new Date());
    await ensurePromptPack();
    const claim = await claimNextWebText();

    return Response.json(claim);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return Response.json({ error: reason }, { status: STATUS_SERVER_ERROR });
  }
}
