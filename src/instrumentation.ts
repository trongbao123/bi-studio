/** Thông báo khi nạp kho prompt lúc khởi động thất bại (server action vẫn tự nạp lại khi được gọi). */
const BOOT_LOAD_FAILED_MESSAGE = "Kho prompt chưa nạp được lúc khởi động; server action sẽ nạp lại khi gọi:";

/** Next gọi một lần khi server khởi động: nạp kho prompt private để page/route/action dựng prompt không phải nạp tay. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { ensurePromptPack } = await import("@/lib/prompts/store");
  await ensurePromptPack().catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(BOOT_LOAD_FAILED_MESSAGE, reason);
  });
}
