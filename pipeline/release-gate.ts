// Cổng chung của các producer đẩy tài nguyên lên GitHub Release (kho SFX, thư viện nhạc AI): cùng một ngưỡng GPU
// và cùng một điều kiện "đang chạy trên Actions có token", chỉ khác biến bật.

/** Tuần dùng GPU từ mức này trở lên thì nhường giọng/ảnh; producer phụ không chạy. */
export const GPU_WARNING_RATIO = 0.7;

/** Repo chứa Release khi biến bật `flag` đúng "1" và job chạy trên GitHub Actions có `GH_TOKEN`; ngược lại null. */
export function releaseRepoFor(flag: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (env[flag] !== "1" || !env.GITHUB_ACTIONS || !env.GH_TOKEN) return null;
  return env.GITHUB_REPOSITORY ?? null;
}
