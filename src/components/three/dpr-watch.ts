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
  let stopped = false;

  const onMediaChange = (): void => {
    media?.removeEventListener("change", onMediaChange);
    try {
      onChange(env.devicePixelRatio());
    } finally {
      if (!stopped) register();
    }
  };

  function register(): void {
    media = env.matchMedia(`(resolution: ${env.devicePixelRatio()}dppx)`);
    media.addEventListener("change", onMediaChange);
  }

  register();
  return () => {
    stopped = true;
    media?.removeEventListener("change", onMediaChange);
  };
}
