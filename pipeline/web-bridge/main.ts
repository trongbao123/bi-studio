import { openSite } from "./browser";
import { CONTEXT_CLOSE_EVENT, DEFAULT_STUDIO_ORIGINS } from "./constants/web-bridge.constant";
import { BridgeCommand } from "./enums/BridgeCommand.enum";
import { WebAiSite } from "./enums/WebAiSite.enum";
import { startWakeServer } from "./server";


/**
 * Mở web AI ra màn hình, chờ chủ kênh đăng nhập rồi tự đóng cửa sổ.
 * @param site - web AI cần đăng nhập
 */
async function login(site: WebAiSite): Promise<void> {
  const context = await openSite(site, true);

  console.log(`Đăng nhập ${site} trong cửa sổ vừa mở, xong thì đóng cửa sổ.`);
  await context.waitForEvent(CONTEXT_CLOSE_EVENT, { timeout: 0 });
}

/** Chạy nền: nghe Studio đánh thức. */
function run(): void {
  const allowedOrigins = process.env.WEB_BRIDGE_ORIGINS?.split(",").map(origin => origin.trim()) ?? DEFAULT_STUDIO_ORIGINS;
  const state = { startedAt: new Date().toISOString(), lastWakeAt: null as string | null };
  startWakeServer({
    allowedOrigins,
    status: () => state,
    onWake: () => {
      state.lastWakeAt = new Date().toISOString();
    },
  });
  console.log("Cầu nối web đang chạy, chờ Studio đánh thức.");
}

/** Lệnh và web AI chủ kênh gõ sau `pnpm web-bridge`. */
const [command, siteArgument] = process.argv.slice(2);
if (command === BridgeCommand.Login) {
  await login((siteArgument as WebAiSite | undefined) ?? WebAiSite.Gemini);
} else {
  run();
}
