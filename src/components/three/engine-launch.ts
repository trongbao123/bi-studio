import type { RealmChoice } from "@/lib/scene3d/xianxia/realm";
import type { BackdropDebug } from "./debug-flags";
import type { Engine, EngineOptions } from "./engine";
import type { QualityProfile } from "./tier";

export type LaunchOptions = {
  canvas: HTMLCanvasElement;
  profile: QualityProfile;
  debug: BackdropDebug;
  /** Nạp động chunk engine (chứa three). */
  importEngine: () => Promise<{ createEngine: (options: EngineOptions) => Promise<Engine> }>;
  /** Cõi của route lúc engine sẵn sàng; `null` = route không còn nền. */
  currentRealm: () => RealmChoice | null;
  onPoster: () => void;
  onFailure: (error: unknown) => void;
};

export type LaunchHandle = {
  /** Bỏ qua khi engine chưa sẵn sàng hoặc đã dừng. */
  setRealm(choice: RealmChoice): void;
  /** Idempotent. Sau khi dừng không còn callback nào được gọi lên; engine dựng muộn bị dispose. */
  stop(): void;
};

/** Khởi động engine nền và gói vòng đời: huỷ giữa chừng không để lại engine mồ côi hay callback muộn. */
export function launchEngine(options: LaunchOptions): LaunchHandle {
  let stopped = false;
  let engine: Engine | null = null;

  const adoptEngine = (created: Engine) => {
    if (stopped) {
      created.dispose();
      return;
    }

    engine = created;
    const realm = options.currentRealm();
    if (realm) created.setRealm(realm);
  };

  const reportFailure = (error: unknown) => {
    if (!stopped) options.onFailure(error);
  };

  void options
    .importEngine()
    .then(({ createEngine }) =>
      createEngine({
        canvas: options.canvas,
        profile: options.profile,
        debug: options.debug,
        onPoster: () => {
          if (!stopped) options.onPoster();
        },
      }),
    )
    .then(adoptEngine)
    .catch(reportFailure);

  return {
    setRealm(choice) {
      engine?.setRealm(choice);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      engine?.dispose();
      engine = null;
    },
  };
}
