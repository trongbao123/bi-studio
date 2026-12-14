import type { WebGLRenderer } from "three";
import { cloneLook, mixLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import type { PostController } from "@/lib/scene3d/xianxia/world-post";

/**
 * Look đang áp lên renderer (exposure) và hậu kỳ, kèm hai bộ đệm nội suy dựng một lần.
 *
 * @remarks `applied` có thể là look hằng của cõi hoặc bộ đệm `mix`; `base` luôn là bản sao của look đã áp tại lúc chốt điểm xuất phát nên đổi đích giữa chừng không làm look nhảy.
 */
export type LookMixer = {
  /** Đặt look áp đầu tiên của world và dựng hai bộ đệm cùng hình với nó. */
  start(look: RealmLook): void;
  /** Áp ngay look `look` (exposure + hậu kỳ). */
  apply(look: RealmLook): void;
  /** Chốt look đang áp làm điểm xuất phát của lần nội suy kế tiếp; trả về look đó. */
  snapshot(): RealmLook;
  /** Áp look nội suy `base → target` với trọng số `weight`; `weight` ≥ 1 thì áp đúng look hằng `target`. */
  blendToward(target: RealmLook, weight: number): void;
  applied(): RealmLook;
};

export type LookMixerDeps = { renderer: WebGLRenderer; post: PostController };

/** Dựng bộ áp look; chưa áp gì cho tới `start`. */
export function createLookMixer({ renderer, post }: LookMixerDeps): LookMixer {
  let base: RealmLook | null = null;
  let mix: RealmLook | null = null;
  let applied: RealmLook | null = null;
  const apply = (look: RealmLook): void => {
    applied = look;
    renderer.toneMappingExposure = look.exposure;
    post.setLook(look);
  };
  return {
    start(look) {
      base = cloneLook(look);
      mix = cloneLook(look);
      apply(look);
    },
    apply,
    snapshot: () => mixLook(applied!, applied!, 0, base!),
    blendToward(target, weight) {
      if (weight >= 1) apply(target);
      else apply(mixLook(base!, target, weight, mix!));
    },
    applied: () => applied!,
  };
}
