/**
 * Đường dẫn KHÔNG qua cổng đăng nhập của proxy.ts. Mỗi đường dẫn ở đây phải TỰ kiểm quyền bên trong route.
 *
 * - `/about`, `/privacy`, `/login`: Google bắt buộc công khai để duyệt OAuth; không chứa dữ liệu.
 * - `/api/youtube/websub`: hub của Google gọi không đăng nhập — route tự kiểm chữ ký HMAC.
 * - `/api/cron/daily`: Vercel Cron gọi với `Authorization: Bearer CRON_SECRET` — route tự kiểm (cronAuth),
 *   chưa đặt secret thì trả 503 chứ không chạy.
 * - `/api/i2v/progress`: kernel Kaggle gọi với `Authorization: Bearer I2V_PROGRESS_TOKEN` — route tự kiểm;
 *   GET chỉ trả số bước/giây/VRAM nên để đọc công khai được.
 * - `/brand-mark.png`, `/icon.png`, `/apple-icon.png`, `/manifest.webmanifest`: logo tĩnh — trang đăng nhập
 *   và icon tab/màn hình chính cần thấy khi chưa đăng nhập; không chứa dữ liệu.
 * - `/icon-512.png`, `/icon-maskable-512.png`: icon 512 trong manifest PWA (cài lên màn hình chính).
 * - `/models/dragon-khyoocumber.glb`, `/realms/tien-canh.webp`: mô hình rồng và poster của nền 3D — trang đăng nhập cũng dựng nền, ảnh/GLB bị chuyển sang /login thì nền hỏng; chỉ là asset tĩnh.
 * - `/sw.js`: service worker Web Push — trình duyệt tải/cập nhật nó, nếu bị chuyển sang /login thì không cập nhật được; chỉ chứa mã xử lý push.
 *
 * Máy ngoài gọi thì KHÔNG có cookie phiên, nên thiếu ở đây là proxy trả 401 trước khi vào route — tính năng chết câm.
 */
export const PUBLIC_PATHS = new Set([
  "/about",
  "/privacy",
  "/login",
  "/api/youtube/websub",
  "/api/cron/daily",
  "/api/i2v/progress",
  "/brand-mark.png",
  "/icon.png",
  "/apple-icon.png",
  "/manifest.webmanifest",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/sw.js",
  "/models/dragon-khyoocumber.glb",
  "/realms/tien-canh.webp",
]);
