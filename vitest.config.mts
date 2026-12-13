import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  envDir: false,
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts", "pipeline/**/*.test.ts"],
          exclude: ["**/*.ffmpeg.test.ts", "**/*.timing.test.ts"],
        },
      },
      {
        // Test đo thời gian: chạy một mình (sau mọi project khác, từng file một) để không tranh CPU với test song song.
        extends: true,
        test: {
          name: "timing",
          include: ["src/**/*.timing.test.ts"],
          fileParallelism: false,
          sequence: { groupOrder: 2 },
        },
      },
      {
        extends: true,
        test: {
          name: "ffmpeg",
          include: ["src/**/*.ffmpeg.test.ts", "pipeline/**/*.ffmpeg.test.ts"],
        },
      },
    ],
    // 5 giây mặc định là quá sát: chạy cả bộ, vitest mở 94 worker song song nên test đọc file/đo giờ
    // (scene-terrain, geo-base) có lần quá hạn rồi đỏ oan dù chạy riêng chỉ hơn 1 giây.
    testTimeout: 20_000,
  },
});
