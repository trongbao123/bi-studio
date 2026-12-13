export type MediaQueryLike = {
  addEventListener(type: "change", cb: () => void): void;
  removeEventListener(type: "change", cb: () => void): void;
};

export type PixelRatioEnv = {
  matchMedia(query: string): MediaQueryLike;
  devicePixelRatio(): number;
};

/** Báo khi devicePixelRatio đổi (kéo cửa sổ sang màn khác, zoom); trả hàm huỷ. */
export function watchPixelRatio(onChange: (dpr: number) => void, env: PixelRatioEnv): () => void {
  let media: MediaQueryLike | null = null;

  const onMediaChange = (): void => {
    media?.removeEventListener("change", onMediaChange);
    onChange(env.devicePixelRatio());
    register();
  };

  function register(): void {
    media = env.matchMedia(`(resolution: ${env.devicePixelRatio()}dppx)`);
    media.addEventListener("change", onMediaChange);
  }

  register();
  return () => media?.removeEventListener("change", onMediaChange);
}
