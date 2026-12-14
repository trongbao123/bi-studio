import { describe, expect, it, vi } from "vitest";
import { currentRealmOverride, pushRealmOverride, subscribeRealmOverride } from "./realm-override";

describe("realm-override", () => {
  it("chưa đẩy thì null", () => {
    expect(currentRealmOverride()).toBeNull();
  });

  it("đẩy dung-nham thì trả dung-nham và gọi listener đúng 1 lần", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeRealmOverride(listener);
    const release = pushRealmOverride("dung-nham");
    expect(currentRealmOverride()).toBe("dung-nham");
    expect(listener).toHaveBeenCalledTimes(1);
    release();
    unsubscribe();
    expect(currentRealmOverride()).toBeNull();
  });

  it("đẩy lồng A rồi B thì B thắng; gỡ B về A; gỡ A về null", () => {
    const releaseA = pushRealmOverride("tran-phap");
    const releaseB = pushRealmOverride("dung-nham");
    expect(currentRealmOverride()).toBe("dung-nham");
    releaseB();
    expect(currentRealmOverride()).toBe("tran-phap");
    releaseA();
    expect(currentRealmOverride()).toBeNull();
  });

  it("gỡ lần đẩy cũ khi lần đẩy mới hơn còn sống thì lần mới vẫn thắng", () => {
    const releaseA = pushRealmOverride("tran-phap");
    const releaseB = pushRealmOverride("dung-nham");
    releaseA();
    expect(currentRealmOverride()).toBe("dung-nham");
    releaseB();
    expect(currentRealmOverride()).toBeNull();
  });

  it("gỡ lặp không đổi gì và không gọi listener thừa", () => {
    const releaseA = pushRealmOverride("tran-phap");
    const releaseB = pushRealmOverride("dung-nham");
    releaseB();
    const listener = vi.fn();
    const unsubscribe = subscribeRealmOverride(listener);
    releaseB();
    expect(listener).not.toHaveBeenCalled();
    expect(currentRealmOverride()).toBe("tran-phap");
    releaseA();
    unsubscribe();
  });

  it("huỷ đăng ký thì listener không còn được gọi", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeRealmOverride(listener);
    unsubscribe();
    pushRealmOverride("dung-nham")();
    expect(listener).not.toHaveBeenCalled();
  });
});
