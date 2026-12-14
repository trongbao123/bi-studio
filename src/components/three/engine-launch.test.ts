import { describe, expect, it, vi } from "vitest";
import type { RealmChoice } from "@/lib/scene3d/xianxia/realm";
import { parseBackdropDebug } from "./debug-flags";
import type { Engine, EngineOptions } from "./engine";
import { launchEngine } from "./engine-launch";
import { profileForTier } from "./tier";

const POSTER = profileForTier("poster");

const HOME: RealmChoice = { realm: "tien-canh", still: false };
const VIDEOS: RealmChoice = { realm: "day-bien", still: false };

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function rig(currentRealm: () => RealmChoice | null = () => HOME) {
  const engine: Engine = { setRealm: vi.fn(), dispose: vi.fn() };
  const created = deferred<Engine>();
  const createEngine = vi.fn<(options: EngineOptions) => Promise<Engine>>(() => created.promise);
  const importing = deferred<{ createEngine: typeof createEngine }>();
  const onPoster = vi.fn();
  const onFailure = vi.fn();
  const handle = launchEngine({
    canvas: {} as HTMLCanvasElement,
    profile: POSTER,
    debug: parseBackdropDebug(""),
    importEngine: () => importing.promise,
    currentRealm,
    onPoster,
    onFailure,
  });
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  return { engine, created, createEngine, importing, onPoster, onFailure, handle, flush };
}

describe("launchEngine", () => {
  it("engine sẵn sàng thì áp cõi hiện tại đúng một lần", async () => {
    const r = rig();
    r.importing.resolve({ createEngine: r.createEngine });
    await r.flush();
    r.created.resolve(r.engine);
    await r.flush();
    expect(r.engine.setRealm).toHaveBeenCalledExactlyOnceWith(HOME);
    expect(r.createEngine.mock.calls[0][0]).toMatchObject({ profile: POSTER });
  });

  it("setRealm trước khi sẵn sàng bị bỏ qua, sau khi sẵn sàng chuyển tiếp", async () => {
    const r = rig();
    r.handle.setRealm(VIDEOS);
    r.importing.resolve({ createEngine: r.createEngine });
    await r.flush();
    r.created.resolve(r.engine);
    await r.flush();
    r.handle.setRealm(VIDEOS);
    expect(r.engine.setRealm).toHaveBeenNthCalledWith(1, HOME);
    expect(r.engine.setRealm).toHaveBeenNthCalledWith(2, VIDEOS);
  });

  it("stop trước khi engine dựng xong thì dispose engine và không áp cõi", async () => {
    const r = rig();
    r.importing.resolve({ createEngine: r.createEngine });
    await r.flush();
    r.handle.stop();
    r.created.resolve(r.engine);
    await r.flush();
    expect(r.engine.dispose).toHaveBeenCalledOnce();
    expect(r.engine.setRealm).not.toHaveBeenCalled();
  });

  it("onPoster của engine gọi trước stop thì báo lên, gọi sau stop thì bị bỏ", async () => {
    const r = rig();
    r.importing.resolve({ createEngine: r.createEngine });
    await r.flush();
    const passed = r.createEngine.mock.calls[0][0].onPoster;
    passed();
    expect(r.onPoster).toHaveBeenCalledTimes(1);
    r.handle.stop();
    passed();
    expect(r.onPoster).toHaveBeenCalledTimes(1);
  });

  it("lỗi nạp hoặc dựng engine: báo một lần khi còn sống, im lặng sau stop", async () => {
    const live = rig();
    live.importing.reject(new Error("chunk hỏng"));
    await live.flush();
    expect(live.onFailure).toHaveBeenCalledTimes(1);

    const cancelled = rig();
    cancelled.importing.resolve({ createEngine: cancelled.createEngine });
    await cancelled.flush();
    cancelled.handle.stop();
    cancelled.created.reject(new Error("dựng lỗi"));
    await cancelled.flush();
    expect(cancelled.onFailure).not.toHaveBeenCalled();
  });

  it("stop sau khi sẵn sàng dispose đúng một lần và setRealm sau đó bị bỏ", async () => {
    const r = rig();
    r.importing.resolve({ createEngine: r.createEngine });
    await r.flush();
    r.created.resolve(r.engine);
    await r.flush();
    r.handle.stop();
    r.handle.stop();
    r.handle.setRealm(VIDEOS);
    expect(r.engine.dispose).toHaveBeenCalledOnce();
    expect(r.engine.setRealm).toHaveBeenCalledTimes(1);
  });

  it("AC-1: route không còn cõi lúc engine sẵn sàng thì không gọi setRealm và không ném", async () => {
    const r = rig(() => null);
    r.importing.resolve({ createEngine: r.createEngine });
    await r.flush();
    r.created.resolve(r.engine);
    await r.flush();
    expect(r.engine.setRealm).not.toHaveBeenCalled();
    expect(r.onFailure).not.toHaveBeenCalled();
  });
});
